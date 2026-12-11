import { Logger } from '@nestjs/common';
import type { TestingModule } from '@nestjs/testing';
import { sql, type ControlledTransaction, type Kysely } from 'kysely';
import type { AuthenticatedUser } from '../../src/auth/authenticated-user';
import { IngredientsService } from '../../src/catalog/ingredients/ingredients.service';
import { ProblemException, type ProblemDetails } from '../../src/common/problem/problem-details';
import type { Database } from '../../src/database/database.types';
import { InventoryService } from '../../src/inventory/inventory.service';
import { OrderStatusService } from '../../src/orders/order-status.service';
import { OrdersModule } from '../../src/orders/orders.module';
import { OrdersService } from '../../src/orders/orders.service';
import { insertIngredient, insertUser } from '../support/fixtures';
import { apiKysely, compileOrderCreation, insertOrderableMenuItem, stockOf } from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';
import { waitUntilLockWaiters } from '../support/wait-for-lock';

/**
 * Order creation (S3-16, lock order K4) and status changes (S3-17, lock order K13) against concurrent
 * ingredient changes of #174 on a real PostgreSQL server, with the real services: CatalogModule
 * (IngredientsService), OrderCreationModule and OrdersModule over one pool.
 *
 * - `IngredientsService.updateIngredient` with a new unit locks the `inventory` row FOR UPDATE
 *   (`isStockInUse`) before it updates the `ingredients` row.
 * - `IngredientsService.deactivateIngredient` locks only the `ingredients` row (its UPDATE).
 * - `POST /orders` reads `ingredients` without a lock, after `menu_items` FOR SHARE and `inventory`
 *   FOR UPDATE.
 * - `PENDING → PREPARING` locks `orders` FOR UPDATE, then `inventory` FOR UPDATE; no `ingredients` lock.
 *
 * To stop a service between two of its statements, the test holds a row lock of its own that a
 * later statement of that service needs: the `ingredients` row (FOR UPDATE: blocks an UPDATE of it
 * and the FOR KEY SHARE of a foreign key check against it) or a `users` row (FOR UPDATE: blocks the
 * foreign key check of an audit entry). The services' pool has an `application_name` of its own, so
 * the barriers (`waitUntilLockWaiters`) count only its connections; no test sleeps for a fixed time.
 * Every Transaction retry is logged as a warning, so "no deadlock, one attempt" is checked by the
 * absence of warnings.
 */

const LABEL = 'orders_ingredient_race';
const APP_NAME = `pc_orders_ingredient_${process.pid}`;

/** What a service call ended with; never rejects for a contract error. */
interface Outcome<T> {
  status: number;
  value?: T;
  problem?: ProblemDetails;
}

async function outcomeOf<T>(work: Promise<T>, success = 200): Promise<Outcome<T>> {
  try {
    return { status: success, value: await work };
  } catch (error) {
    if (error instanceof ProblemException) {
      return { status: error.getStatus(), problem: error.toProblem() };
    }
    throw error;
  }
}

describeWithDatabase('Orders against concurrent ingredient changes (#174) on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let moduleRef: TestingModule;
  let orders: OrdersService;
  let status: OrderStatusService;
  let ingredients: IngredientsService;
  let inventory: InventoryService;
  const users = { waiter: '', chef: '', manager: '' };
  let keys = 0;
  const open: ControlledTransaction<Database>[] = [];
  let warn: jest.SpyInstance;
  let stockInUse: jest.SpyInstance;

  beforeAll(async () => {
    database = await createTestDatabase(LABEL);
    db = database.db;
    moduleRef = await compileOrderCreation(apiKysely(LABEL, { maxConnections: 8, applicationName: APP_NAME }), [OrdersModule]);
    orders = moduleRef.get(OrdersService);
    status = moduleRef.get(OrderStatusService, { strict: false });
    ingredients = moduleRef.get(IngredientsService, { strict: false });
    inventory = moduleRef.get(InventoryService, { strict: false });
    users.waiter = await insertUser(db, 'WAITER');
    users.chef = await insertUser(db, 'CHEF');
    users.manager = await insertUser(db, 'MANAGER');
  });

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn');
    // IngredientsService reaches it through STOCK_RECORDS (useExisting), so this counts its attempts.
    stockInUse = jest.spyOn(inventory, 'isStockInUse');
  });

  afterEach(async () => {
    // A failed test must not leave a lock behind for the next one.
    for (const trx of open.splice(0)) {
      if (!trx.isCommitted && !trx.isRolledBack) {
        await trx.rollback().execute();
      }
    }
    warn?.mockRestore();
    stockInUse?.mockRestore();
  });

  afterAll(async () => {
    await moduleRef?.close();
    await database?.destroy();
  });

  function nextKey(prefix: string): string {
    keys += 1;
    return `${prefix}-${String(keys).padStart(4, '0')}`;
  }

  const chef = (): AuthenticatedUser => ({ id: users.chef, role: 'CHEF', permissions: [] });

  /** An ingredient with `onHand` and a menu item whose current recipe needs `quantity` of it per portion. */
  async function dish(unit: 'g' | 'piece', onHand: number, quantity: string): Promise<{ ingredientId: string; menuItemId: string }> {
    const ingredientId = await insertIngredient(db, { unit, onHand });
    const menuItemId = await insertOrderableMenuItem(db, { updatedBy: users.manager, lines: [{ ingredientId, quantity }] });
    return { ingredientId, menuItemId };
  }

  function createOrder(menuItemId: string, quantity = 1) {
    return outcomeOf(
      orders.createOrder({ userId: users.waiter, idempotencyKey: nextKey('order-key'), order: { items: [{ menuItemId, quantity }] } }),
      201,
    );
  }

  function startPreparation(orderId: string) {
    return outcomeOf(status.updateStatus({ user: chef(), orderId, idempotencyKey: nextKey('status-key'), update: { status: 'PREPARING' } }));
  }

  /** Changes only the unit; name, threshold and `active` stay as `insertIngredient` wrote them. */
  async function changeUnit(ingredientId: string, unit: 'g' | 'ml' | 'piece') {
    const row = await db.selectFrom('ingredients').select(['name', 'low_stock_threshold']).where('id', '=', ingredientId).executeTakeFirstOrThrow();
    return outcomeOf(
      ingredients.updateIngredient(ingredientId, { name: row.name, unit, lowStockThreshold: Number(row.low_stock_threshold), active: true }, users.manager),
    );
  }

  /** Locks one row FOR UPDATE in a transaction of the test, until the test commits or rolls it back. */
  async function holdRow(table: 'ingredients' | 'users', id: string): Promise<ControlledTransaction<Database>> {
    const trx = await db.startTransaction().execute();
    open.push(trx);
    await sql`SELECT id FROM ${sql.table(table)} WHERE id = ${id} FOR UPDATE`.execute(trx);
    return trx;
  }

  /** The statements of the services' pool that wait for a lock, as pg_stat_activity shows them. */
  async function waitingStatements(): Promise<string[]> {
    const { rows } = await sql<{ query: string }>`
      SELECT query FROM pg_stat_activity WHERE application_name = ${APP_NAME} AND wait_event_type = 'Lock' ORDER BY query`.execute(db);
    return rows.map((row) => row.query.trim());
  }

  /** True when another transaction holds a lock on the ingredient row that conflicts with FOR UPDATE. */
  async function ingredientRowLocked(ingredientId: string): Promise<boolean> {
    try {
      await sql`SELECT id FROM ingredients WHERE id = ${ingredientId} FOR UPDATE NOWAIT`.execute(db);
      return false;
    } catch (error) {
      if ((error as { code?: unknown }).code === '55P03') return true;
      throw error;
    }
  }

  async function stockNumbers(ingredientId: string): Promise<[number, number, number]> {
    const stock = await stockOf(db, ingredientId);
    return [Number(stock.on_hand), Number(stock.reserved), Number(stock.available)];
  }

  async function unitOf(ingredientId: string): Promise<string> {
    const row = await db.selectFrom('ingredients').select('unit').where('id', '=', ingredientId).executeTakeFirstOrThrow();
    return row.unit;
  }

  async function reservationStatuses(ingredientId: string): Promise<string[]> {
    const rows = await db.selectFrom('reservations').select('status').where('ingredient_id', '=', ingredientId).orderBy('created_at').execute();
    return rows.map((row) => row.status);
  }

  async function movementTypes(ingredientId: string): Promise<string[]> {
    const rows = await db.selectFrom('stock_movements').select('type').where('ingredient_id', '=', ingredientId).orderBy('created_at').orderBy('type').execute();
    return rows.map((row) => row.type);
  }

  async function orderCountOf(menuItemId: string): Promise<number> {
    const { total } = await db
      .selectFrom('order_items')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .where('menu_item_id', '=', menuItemId)
      .executeTakeFirstOrThrow();
    return Number(total);
  }

  it('1. a unit change holds the stock row: an order of the ingredient waits for it and ends with 409 INSUFFICIENT_STOCK', async () => {
    const { ingredientId, menuItemId } = await dish('g', 0, '100');

    // The unit change locks the stock row (isStockInUse: no stock, nothing reserved), then waits
    // for the test's lock on the ingredient row in its UPDATE, still holding the stock row.
    const holder = await holdRow('ingredients', ingredientId);
    const unitChange = changeUnit(ingredientId, 'ml');
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [unitChange] });
    const order = createOrder(menuItemId);
    await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [unitChange, order] });

    const waiting = await waitingStatements();
    expect(waiting).toHaveLength(2);
    expect(waiting).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^select .* from "inventory" .* for update$/), // the order, behind the unit change
        expect.stringMatching(/^update "ingredients" set/), // the unit change, behind the test
      ]),
    );

    await holder.rollback().execute();

    await expect(unitChange).resolves.toMatchObject({ status: 200, value: { id: ingredientId, unit: 'ml' } });
    await expect(order).resolves.toMatchObject({
      status: 409,
      problem: { code: 'INSUFFICIENT_STOCK', shortages: [{ ingredientId, required: 100, available: 0 }] },
    });
    expect(await unitOf(ingredientId)).toBe('ml');
    expect(await stockNumbers(ingredientId)).toEqual([0, 0, 0]);
    expect(await orderCountOf(menuItemId)).toBe(0);
    expect(await reservationStatuses(ingredientId)).toEqual([]);
    // One savepoint attempt of the unit change, one transaction attempt each, no deadlock.
    expect(stockInUse).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('2. an order holds the stock row: a unit change waits for it and, once the reservation is committed, ends with 409 RESOURCE_IN_USE', async () => {
    const { ingredientId, menuItemId } = await dish('g', 500, '100');

    // The order locks the stock row, then waits for the test's lock on the ingredient row in the
    // foreign key check of its reservation (FOR KEY SHARE), still holding the stock row.
    const holder = await holdRow('ingredients', ingredientId);
    const order = createOrder(menuItemId, 2);
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [order] });
    const unitChange = changeUnit(ingredientId, 'ml');
    await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [order, unitChange] });

    const waiting = await waitingStatements();
    expect(waiting).toHaveLength(2);
    expect(waiting).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^insert into "reservations"/), // the order, behind the test
        expect.stringMatching(/^select .* from "inventory" .* for update$/), // the unit change, behind the order
      ]),
    );

    await holder.rollback().execute();

    await expect(order).resolves.toMatchObject({ status: 201, value: { body: { status: 'PENDING' } } });
    await expect(unitChange).resolves.toMatchObject({ status: 409, problem: { code: 'RESOURCE_IN_USE' } });
    expect(await unitOf(ingredientId)).toBe('g');
    expect(await stockNumbers(ingredientId)).toEqual([500, 200, 300]);
    expect(await reservationStatuses(ingredientId)).toEqual(['ACTIVE']);
    // The unit change read the stock row only after the order had committed: one attempt, no retry.
    expect(stockInUse).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('3. a PENDING order whose ingredient is deactivated starts preparation as usual; new orders of the menu item get 422 MENU_ITEM_UNAVAILABLE', async () => {
    const { ingredientId, menuItemId } = await dish('piece', 10, '2');
    const order = await createOrder(menuItemId);
    expect(order).toMatchObject({ status: 201 });
    const orderId = (order.value?.body as { id: string }).id;

    const deactivated = await outcomeOf(ingredients.deactivateIngredient(ingredientId, users.manager));
    expect(deactivated).toMatchObject({ status: 200, value: { id: ingredientId, active: false } });

    // Contract 0.4.0 (DELETE /ingredients/{ingredientId}): PENDING orders keep their ACTIVE
    // reservations, and starting preparation consumes them as usual.
    await expect(startPreparation(orderId)).resolves.toMatchObject({ status: 200, value: { body: { id: orderId, status: 'PREPARING' } } });
    expect(await stockNumbers(ingredientId)).toEqual([8, 0, 8]);
    expect(await reservationStatuses(ingredientId)).toEqual(['CONSUMED']);

    // Exactly once: a second PREPARING, with another key, changes nothing.
    await expect(startPreparation(orderId)).resolves.toMatchObject({ status: 409, problem: { code: 'INVALID_STATUS_TRANSITION' } });
    expect(await stockNumbers(ingredientId)).toEqual([8, 0, 8]);
    expect(await movementTypes(ingredientId)).toEqual(['RESERVE', 'CONSUME']);

    await expect(createOrder(menuItemId)).resolves.toMatchObject({ status: 422, problem: { code: 'MENU_ITEM_UNAVAILABLE' } });
    expect(await orderCountOf(menuItemId)).toBe(1);
  });

  it('4. a deactivation that holds the ingredient row does not hold up PREPARING (K13 takes no ingredients lock), without a deadlock', async () => {
    const { ingredientId, menuItemId } = await dish('piece', 10, '2');
    const order = await createOrder(menuItemId);
    expect(order).toMatchObject({ status: 201 });
    const orderId = (order.value?.body as { id: string }).id;

    // The deactivation updates (and so locks) the ingredient row, then waits for the test's lock
    // on the manager's user row in the foreign key check of its audit entry, still holding the row.
    const holder = await holdRow('users', users.manager);
    const deactivation = outcomeOf(ingredients.deactivateIngredient(ingredientId, users.manager));
    let deactivationSettled = false;
    void deactivation.then(
      () => (deactivationSettled = true),
      () => (deactivationSettled = true),
    );
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [deactivation] });
    expect(await waitingStatements()).toEqual([expect.stringMatching(/^insert into "audit_logs"/)]);
    expect(await ingredientRowLocked(ingredientId)).toBe(true);

    // PREPARING must finish while the deactivation still holds the ingredient row. The barrier
    // fails fast if a second connection of the pool ever waits for a lock in the meantime.
    const preparing = startPreparation(orderId);
    const preparingWaited = waitUntilLockWaiters(db, APP_NAME, 2, { pending: [preparing] }).then(
      () => true,
      () => false,
    );
    expect(await preparingWaited).toBe(false);
    await expect(preparing).resolves.toMatchObject({ status: 200, value: { body: { id: orderId, status: 'PREPARING' } } });
    expect(deactivationSettled).toBe(false);
    expect(await ingredientRowLocked(ingredientId)).toBe(true);
    expect(await stockNumbers(ingredientId)).toEqual([8, 0, 8]);
    expect(await reservationStatuses(ingredientId)).toEqual(['CONSUMED']);

    await holder.rollback().execute();

    await expect(deactivation).resolves.toMatchObject({ status: 200, value: { id: ingredientId, active: false } });
    const audit = await db
      .selectFrom('audit_logs')
      .select(['action', 'actor_id'])
      .where('entity_type', '=', 'INGREDIENT')
      .where('entity_id', '=', ingredientId)
      .execute();
    expect(audit).toEqual([{ action: 'INGREDIENT_DEACTIVATED', actor_id: users.manager }]);
    expect(await stockNumbers(ingredientId)).toEqual([8, 0, 8]);
    expect(await movementTypes(ingredientId)).toEqual(['RESERVE', 'CONSUME']);
    expect(warn).not.toHaveBeenCalled();
  });
});
