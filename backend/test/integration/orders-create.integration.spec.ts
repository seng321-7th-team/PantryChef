import { Logger } from '@nestjs/common';
import type { TestingModule } from '@nestjs/testing';
import type { ControlledTransaction, Kysely } from 'kysely';
import { RecipesService } from '../../src/catalog/recipes/recipes.service';
import { ProblemException, type ProblemDetails } from '../../src/common/problem/problem-details';
import type { Database, Unit } from '../../src/database/database.types';
import { InventoryService } from '../../src/inventory/inventory.service';
import type { CreateOrderDto } from '../../src/orders/dto/create-order.dto';
import { OrderQueriesService } from '../../src/orders/order-queries.service';
import type { Order } from '../../src/orders/order.types';
import { OrdersService } from '../../src/orders/orders.service';
import { insertIngredient, insertUser } from '../support/fixtures';
import {
  apiKysely,
  compileOrderCreation,
  insertOrderableMenuItem,
  orderTableCounts,
  stockOf,
  type OrderTableCounts,
} from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';
import { backendPid, waitUntilLockWaiters, waitUntilWaitingForLock } from '../support/wait-for-lock';

/**
 * Order creation (`OrdersService.createOrder`, S3-16) on a real PostgreSQL server: the scenarios of
 * the S3-16 plan §10. The service runs in OrderCreationModule with the real menu item, recipe,
 * inventory, ingredient, idempotency and reservation services, its ports bound as in production
 * (order-creation.module.ts).
 *
 * The service has a pool of its own with 12 connections, more than the 10 requests of the largest
 * test, so that PostgreSQL, not the pool, decides who waits; its `application_name` lets the
 * barriers count its connections that wait for a lock. The test's own pool (4 connections) seeds
 * data, holds locks and observes pg_stat_activity. No test sleeps for a fixed time.
 *
 * The HTTP layer of the same flow is tested in orders-create-http.integration.spec.ts. Deadlock
 * retries of runInTransaction are tested in orders-transaction-retry.integration.spec.ts.
 */

const LABEL = 'orders_create';
const APP_NAME = `pc_orders_create_${process.pid}`;

/** What one createOrder call ended with; never rejects for a contract error. */
interface Outcome {
  status: number;
  replayed?: boolean;
  body?: Order;
  problem?: ProblemDetails;
}

describeWithDatabase('POST /orders flow on PostgreSQL (OrdersService)', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let moduleRef: TestingModule;
  let service: OrdersService;
  let queries: OrderQueriesService;
  let waiter: string;
  let manager: string;
  let keys = 0;
  const open: ControlledTransaction<Database>[] = [];

  beforeAll(async () => {
    database = await createTestDatabase(LABEL);
    db = database.db;
    moduleRef = await compileOrderCreation(apiKysely(LABEL, { maxConnections: 12, applicationName: APP_NAME }));
    service = moduleRef.get(OrdersService);
    queries = moduleRef.get(OrderQueriesService);
    waiter = await insertUser(db, 'WAITER');
    manager = await insertUser(db, 'MANAGER');
  });

  afterEach(async () => {
    // A failed test must not leave a lock behind for the next one.
    for (const trx of open.splice(0)) {
      if (!trx.isCommitted && !trx.isRolledBack) {
        await trx.rollback().execute();
      }
    }
  });

  afterAll(async () => {
    await moduleRef?.close();
    await database?.destroy();
  });

  function nextKey(): string {
    keys += 1;
    return `order-key-${String(keys).padStart(4, '0')}`;
  }

  function body(items: Array<{ menuItemId: string; quantity: number; note?: string }>, extra: object = {}): CreateOrderDto {
    return { ...extra, items };
  }

  async function attempt(key: string, order: CreateOrderDto, userId = waiter): Promise<Outcome> {
    try {
      const result = await service.createOrder({ userId, idempotencyKey: key, order });
      return { status: result.status, replayed: result.replayed, body: result.body as Order };
    } catch (error) {
      if (error instanceof ProblemException) {
        return { status: error.getStatus(), problem: error.toProblem() };
      }
      throw error;
    }
  }

  /** An ingredient with stock and a menu item whose current recipe needs `quantity` of it per portion. */
  async function dish(options: {
    onHand: number | string;
    quantity?: string;
    unit?: Unit;
    price?: string;
    name?: string;
    ingredientActive?: boolean;
    menuItemActive?: boolean;
  }): Promise<{ ingredientId: string; menuItemId: string }> {
    const ingredientId = await insertIngredient(db, {
      onHand: options.onHand,
      unit: options.unit ?? 'piece',
      active: options.ingredientActive ?? true,
    });
    const menuItemId = await insertOrderableMenuItem(db, {
      name: options.name,
      price: options.price,
      active: options.menuItemActive,
      updatedBy: manager,
      lines: [{ ingredientId, quantity: options.quantity ?? '1' }],
    });
    return { ingredientId, menuItemId };
  }

  /** Locks the stock row FOR UPDATE in a transaction of the test, so orders queue behind it. */
  async function holdStock(ingredientId: string): Promise<ControlledTransaction<Database>> {
    const trx = await db.startTransaction().execute();
    open.push(trx);
    await trx.selectFrom('inventory').select('on_hand').where('ingredient_id', '=', ingredientId).forUpdate().execute();
    return trx;
  }

  function delta(before: OrderTableCounts, after: OrderTableCounts): Partial<OrderTableCounts> {
    return Object.fromEntries(Object.entries(after).map(([table, count]) => [table, count - before[table as keyof OrderTableCounts]]));
  }

  async function reserveMovements(ingredientId: string) {
    return db
      .selectFrom('stock_movements')
      .select(['order_id', 'quantity', 'on_hand_after', 'reserved_after'])
      .where('ingredient_id', '=', ingredientId)
      .where('type', '=', 'RESERVE')
      .orderBy('reserved_after')
      .execute();
  }

  it('1. sells the last 3 portions to exactly 3 of 10 concurrent orders', async () => {
    const { ingredientId, menuItemId } = await dish({ onHand: 3, name: 'Last Pizza' });
    const before = await orderTableCounts(db);

    const holder = await holdStock(ingredientId);
    const attempts = Array.from({ length: 10 }, () => attempt(nextKey(), body([{ menuItemId, quantity: 1 }])));
    // All 10 transactions are open at once and wait for the same stock row.
    await waitUntilLockWaiters(db, APP_NAME, 10, { pending: attempts });
    await holder.commit().execute();
    const outcomes = await Promise.all(attempts);

    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([201, 201, 201, 409, 409, 409, 409, 409, 409, 409]);
    for (const outcome of outcomes.filter((candidate) => candidate.status === 409)) {
      expect(outcome.problem).toMatchObject({
        code: 'INSUFFICIENT_STOCK',
        shortages: [{ ingredientId, unit: 'piece', required: 1, available: 0 }],
      });
    }
    const stock = await stockOf(db, ingredientId);
    expect([Number(stock.on_hand), Number(stock.reserved), Number(stock.available)]).toEqual([3, 3, 0]);
    expect(delta(before, await orderTableCounts(db))).toEqual({
      orders: 3,
      order_items: 3,
      order_status_history: 3,
      reservations: 3,
      stock_movements: 3,
      idempotency_records: 3,
    });
    const movements = await reserveMovements(ingredientId);
    expect(movements.map((movement) => [Number(movement.on_hand_after), Number(movement.reserved_after)])).toEqual([
      [3, 1],
      [3, 2],
      [3, 3],
    ]);
  });

  it('1b. compares and adds in PostgreSQL numeric: 3 × 0.1 fits into 0.3, 3 × 12.35 is 37.05', async () => {
    const { ingredientId, menuItemId } = await dish({ onHand: '0.3', quantity: '0.1', unit: 'g', price: '12.35' });

    const exact = await attempt(nextKey(), body([{ menuItemId, quantity: 3 }]));
    const more = await attempt(nextKey(), body([{ menuItemId, quantity: 1 }]));

    // In JavaScript, 0.1 * 3 > 0.3 and 12.35 * 3 = 37.050000000000004.
    expect(exact).toMatchObject({ status: 201, body: { totalPrice: 37.05, items: [{ unitPrice: 12.35 }] } });
    const { total_price } = await db
      .selectFrom('orders')
      .select('total_price')
      .where('id', '=', exact.body?.id ?? '')
      .executeTakeFirstOrThrow();
    expect(total_price).toBe('37.05');
    expect(more.problem).toMatchObject({ code: 'INSUFFICIENT_STOCK', shortages: [{ required: 0.1, available: 0 }] });
    expect(Number((await stockOf(db, ingredientId)).available)).toBe(0);
  });

  it('2. two concurrent requests with the same key and body create one order; the second is its replay', async () => {
    const { ingredientId, menuItemId } = await dish({ onHand: 10 });
    const before = await orderTableCounts(db);
    const key = nextKey();
    const order = body([{ menuItemId, quantity: 1 }], { tableLabel: 'T2' });

    const holder = await holdStock(ingredientId);
    const first = attempt(key, order);
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [first] });
    const second = attempt(key, order); // waits for the first transaction's key
    await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [first, second] });
    await holder.commit().execute();
    const [a, b] = await Promise.all([first, second]);

    expect(a).toMatchObject({ status: 201, replayed: false });
    expect(b).toMatchObject({ status: 201, replayed: true });
    expect(b.body).toEqual(a.body);
    expect(delta(before, await orderTableCounts(db))).toMatchObject({ orders: 1, reservations: 1, idempotency_records: 1 });
  });

  it('3. two concurrent requests with the same key and different bodies: 201 and 422 IDEMPOTENCY_KEY_REUSED', async () => {
    const { ingredientId, menuItemId } = await dish({ onHand: 10 });
    const before = await orderTableCounts(db);
    const key = nextKey();

    const holder = await holdStock(ingredientId);
    const first = attempt(key, body([{ menuItemId, quantity: 1 }]));
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [first] });
    const second = attempt(key, body([{ menuItemId, quantity: 2 }]));
    await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [first, second] });
    await holder.commit().execute();
    const [a, b] = await Promise.all([first, second]);

    expect(a).toMatchObject({ status: 201, replayed: false });
    expect(b).toMatchObject({ status: 422, problem: { code: 'IDEMPOTENCY_KEY_REUSED' } });
    expect(delta(before, await orderTableCounts(db))).toMatchObject({ orders: 1, idempotency_records: 1 });
  });

  it('4. when the first request rolls back with 409, the waiting request with the same key is processed as new', async () => {
    const { ingredientId, menuItemId } = await dish({ onHand: 1, quantity: '2' });
    const before = await orderTableCounts(db);
    const key = nextKey();
    const order = body([{ menuItemId, quantity: 1 }]);

    const holder = await holdStock(ingredientId);
    const first = attempt(key, order);
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [first] });
    const second = attempt(key, order);
    await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [first, second] });

    // A stock correction queues for the stock row behind the first request, so it runs after
    // the first request's check and before the second request's check.
    const correction = await db.startTransaction().execute();
    open.push(correction);
    const correctionPid = await backendPid(correction);
    const correctionLock = correction.selectFrom('inventory').select('on_hand').where('ingredient_id', '=', ingredientId).forUpdate().execute();
    await waitUntilWaitingForLock(db, correctionPid, { pending: correctionLock });

    await holder.commit().execute();
    const a = await first;
    await correctionLock;
    await correction.updateTable('inventory').set({ on_hand: '10' }).where('ingredient_id', '=', ingredientId).execute();
    await correction.commit().execute();
    const b = await second;

    expect(a).toMatchObject({ status: 409, problem: { code: 'INSUFFICIENT_STOCK', shortages: [{ required: 2, available: 1 }] } });
    expect(b).toMatchObject({ status: 201, replayed: false });
    expect(delta(before, await orderTableCounts(db))).toMatchObject({ orders: 1, reservations: 1, idempotency_records: 1 });
  });

  it('5. in sequence: a committed key is replayed; after a 409 and a stock correction the same key creates the order', async () => {
    const { ingredientId, menuItemId } = await dish({ onHand: 1 });
    const inventory = moduleRef.get(InventoryService, { strict: false });

    const committedKey = nextKey();
    const created = await attempt(committedKey, body([{ menuItemId, quantity: 1 }]));
    const replayed = await attempt(committedKey, body([{ menuItemId, quantity: 1 }]));
    expect(created).toMatchObject({ status: 201, replayed: false });
    expect(replayed).toMatchObject({ status: 201, replayed: true });
    expect(replayed.body).toEqual(created.body);

    const failedKey = nextKey();
    const refused = await attempt(failedKey, body([{ menuItemId, quantity: 2 }]));
    expect(refused).toMatchObject({ status: 409, problem: { code: 'INSUFFICIENT_STOCK' } });

    await inventory.adjustStock({ ingredientId, quantityDelta: 5, reason: 'PURCHASE_RECEIVED' }, manager);
    const retried = await attempt(failedKey, body([{ menuItemId, quantity: 2 }]));

    expect(retried).toMatchObject({ status: 201, replayed: false });
    expect(retried.body?.id).not.toBe(created.body?.id);
    const stock = await stockOf(db, ingredientId);
    expect([Number(stock.on_hand), Number(stock.reserved)]).toEqual([6, 3]);
  });

  it('6. a 409 or 422 leaves no order, item, reservation, movement or key, and the stock as it was', async () => {
    const sufficient = await insertIngredient(db, { onHand: 10, unit: 'g' });
    const short = await insertIngredient(db, { onHand: 2, unit: 'g' });
    const menuItemId = await insertOrderableMenuItem(db, {
      updatedBy: manager,
      lines: [
        { ingredientId: sufficient, quantity: '2' },
        { ingredientId: short, quantity: '2' },
      ],
    });
    const archived = await dish({ onHand: 10, menuItemActive: false });
    const inactive = await dish({ onHand: 10, ingredientActive: false });
    const withoutRecipe = await insertOrderableMenuItem(db, { updatedBy: manager, lines: [] });
    const unknown = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c99';
    const before = await orderTableCounts(db);
    const ingredients = [sufficient, short, archived.ingredientId, inactive.ingredientId];
    const readStock = () => Promise.all(ingredients.map((id) => stockOf(db, id)));
    const stockBefore = await readStock();
    const readAudit = () => db.selectFrom('audit_logs').selectAll().orderBy('id').execute();
    const auditBefore = await readAudit();

    const retryKey = nextKey();
    const order = body([{ menuItemId, quantity: 2 }]);
    const refused = await attempt(retryKey, order);
    expect(refused).toMatchObject({
      status: 409,
      problem: {
        code: 'INSUFFICIENT_STOCK',
        shortages: [{ ingredientId: short, required: 4, available: 2 }],
      },
    });
    expect(await orderTableCounts(db)).toEqual(before);
    expect(await readStock()).toEqual(stockBefore);
    expect(await readAudit()).toEqual(auditBefore);

    const outcomes = [
      await attempt(nextKey(), body([{ menuItemId: archived.menuItemId, quantity: 1 }])),
      await attempt(nextKey(), body([{ menuItemId: inactive.menuItemId, quantity: 1 }])),
      await attempt(nextKey(), body([{ menuItemId: withoutRecipe, quantity: 1 }])),
      await attempt(nextKey(), body([{ menuItemId: unknown, quantity: 1 }])),
    ];

    expect(outcomes.map((outcome) => [outcome.status, outcome.problem?.code])).toEqual([
      [422, 'MENU_ITEM_UNAVAILABLE'],
      [422, 'MENU_ITEM_UNAVAILABLE'],
      [422, 'MENU_ITEM_UNAVAILABLE'],
      [422, 'MENU_ITEM_UNAVAILABLE'],
    ]);
    expect(await orderTableCounts(db)).toEqual(before);
    expect(await readStock()).toEqual(stockBefore);

    const inventory = moduleRef.get(InventoryService, { strict: false });
    await inventory.adjustStock({ ingredientId: short, quantityDelta: 2, reason: 'PURCHASE_RECEIVED' }, manager);
    expect(await attempt(retryKey, order)).toMatchObject({ status: 201, replayed: false });
  });

  it('7. two items with the same ingredient: two reservations, reserved_after as a running total in item order', async () => {
    const cheese = await insertIngredient(db, { onHand: 1000, unit: 'g' });
    const lettuce = await insertIngredient(db, { onHand: 10, unit: 'piece' });
    const pizza = await insertOrderableMenuItem(db, { updatedBy: manager, lines: [{ ingredientId: cheese, quantity: '100' }] });
    const salad = await insertOrderableMenuItem(db, {
      updatedBy: manager,
      lines: [
        { ingredientId: cheese, quantity: '30' },
        { ingredientId: lettuce, quantity: '1' },
      ],
    });
    await attempt(nextKey(), body([{ menuItemId: salad, quantity: 1 }])); // reserved: cheese 30, lettuce 1

    const created = await attempt(nextKey(), body([{ menuItemId: pizza, quantity: 2 }, { menuItemId: salad, quantity: 1 }]));
    const orderId = created.body?.id ?? '';

    const reservations = await db
      .selectFrom('reservations')
      .innerJoin('order_items', 'order_items.id', 'reservations.order_item_id')
      .innerJoin('stock_movements', 'stock_movements.reservation_id', 'reservations.id')
      .select([
        'order_items.line_no',
        'reservations.ingredient_id',
        'reservations.quantity',
        'reservations.status',
        'stock_movements.on_hand_after',
        'stock_movements.reserved_after',
      ])
      .where('reservations.order_id', '=', orderId)
      .orderBy('order_items.line_no')
      .orderBy('reservations.ingredient_id')
      .execute();
    const lettuceLine = { line_no: 2, ingredient_id: lettuce, quantity: '1', status: 'ACTIVE', on_hand_after: '10', reserved_after: '2' };
    const cheeseLines = [
      { line_no: 1, ingredient_id: cheese, quantity: '200', status: 'ACTIVE', on_hand_after: '1000', reserved_after: '230' },
      { line_no: 2, ingredient_id: cheese, quantity: '30', status: 'ACTIVE', on_hand_after: '1000', reserved_after: '260' },
    ];
    // numeric text without trailing zeros, so the comparison does not depend on the scale.
    const normalized = reservations.map((row) => ({
      ...row,
      quantity: String(Number(row.quantity)),
      on_hand_after: String(Number(row.on_hand_after)),
      reserved_after: String(Number(row.reserved_after)),
    }));
    // Sorted by line, then ingredient id: lettuce sits before or after line 2's cheese.
    expect(normalized).toEqual(
      cheese < lettuce ? [cheeseLines[0], cheeseLines[1], lettuceLine] : [cheeseLines[0], lettuceLine, cheeseLines[1]],
    );

    const history = await db.selectFrom('order_status_history').selectAll().where('order_id', '=', orderId).execute();
    expect(history).toEqual([expect.objectContaining({ from_status: null, to_status: 'PENDING', changed_by: waiter, reason: null })]);
    const stock = await stockOf(db, cheese);
    expect([Number(stock.on_hand), Number(stock.reserved)]).toEqual([1000, 260]);
  });

  it('8. after a recipe change new orders use the new version and earlier orders keep theirs', async () => {
    const { ingredientId, menuItemId } = await dish({ onHand: 100 });
    const recipes = moduleRef.get(RecipesService, { strict: false });

    const earlier = await attempt(nextKey(), body([{ menuItemId, quantity: 1 }]));
    await recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId, quantity: 3 }] }, manager);
    const later = await attempt(nextKey(), body([{ menuItemId, quantity: 1 }]));

    expect(earlier.body?.items[0].recipeVersion).toBe(1);
    expect(later.body?.items[0].recipeVersion).toBe(2);
    expect((await queries.getOrder(earlier.body?.id ?? '')).items[0].recipeVersion).toBe(1);
    const quantities = await db
      .selectFrom('reservations')
      .select(['order_id', 'quantity'])
      .where('ingredient_id', '=', ingredientId)
      .execute();
    expect(new Map(quantities.map((row) => [row.order_id, Number(row.quantity)]))).toEqual(
      new Map([
        [earlier.body?.id, 1],
        [later.body?.id, 3],
      ]),
    );
  });

  describe('9. lock order: menu_items FOR SHARE, then inventory FOR UPDATE; ingredients unlocked', () => {
    let warn: jest.SpyInstance;

    beforeEach(() => {
      warn = jest.spyOn(Logger.prototype, 'warn');
    });

    afterEach(() => {
      warn.mockRestore();
    });

    it('an order and a stock adjustment (#162) on the same stock row both finish, without a deadlock', async () => {
      const { ingredientId, menuItemId } = await dish({ onHand: 5 });
      const inventory = moduleRef.get(InventoryService, { strict: false });

      const holder = await holdStock(ingredientId);
      const order = attempt(nextKey(), body([{ menuItemId, quantity: 1 }]));
      await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [order] });
      const adjustment = inventory.adjustStock({ ingredientId, quantityDelta: 4, reason: 'PURCHASE_RECEIVED' }, manager);
      await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [order, adjustment] });
      await holder.commit().execute();

      await expect(order).resolves.toMatchObject({ status: 201 });
      await expect(adjustment).resolves.toMatchObject({ type: 'ADJUSTMENT', quantity: 4 });
      expect(warn).not.toHaveBeenCalled(); // runInTransaction logs every retry
      const stock = await stockOf(db, ingredientId);
      expect([Number(stock.on_hand), Number(stock.reserved)]).toEqual([9, 1]);
    });

    it('a recipe change waits for an open order that holds the menu item, so the order keeps its version', async () => {
      const { ingredientId, menuItemId } = await dish({ onHand: 50 });
      const recipes = moduleRef.get(RecipesService, { strict: false });

      const holder = await holdStock(ingredientId);
      const order = attempt(nextKey(), body([{ menuItemId, quantity: 1 }]));
      await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [order] });
      // replaceRecipe locks the menu item FOR UPDATE and waits for the order's FOR SHARE.
      const change = recipes.replaceRecipe(menuItemId, { lines: [{ ingredientId, quantity: 2 }] }, manager);
      await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [order, change] });
      await holder.commit().execute();

      await expect(order).resolves.toMatchObject({ status: 201, body: { items: [{ recipeVersion: 1 }] } });
      await expect(change).resolves.toMatchObject({ version: 2 });
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('11. the POST response equals the GET /orders/{orderId} body, items in request order', async () => {
    const soup = await dish({ onHand: 10, name: 'Soup', price: '45.50' });
    const pizza = await dish({ onHand: 10, name: 'Pizza', price: '120.00' });
    const salad = await dish({ onHand: 10, name: 'Salad', price: '60.25' });
    const order = body(
      [
        { menuItemId: salad.menuItemId, quantity: 1, note: 'No dressing' },
        { menuItemId: pizza.menuItemId, quantity: 2 },
        { menuItemId: soup.menuItemId, quantity: 1 },
        { menuItemId: salad.menuItemId, quantity: 2 },
      ],
      { tableLabel: 'T11', note: 'Window seat' },
    );

    const created = await attempt(nextKey(), order);
    const read = await queries.getOrder(created.body?.id ?? '');

    expect(read).toEqual(created.body);
    expect(Object.keys(read)).toEqual(Object.keys(created.body ?? {}));
    expect(read.items.map((item) => [item.menuItemId, item.quantity])).toEqual([
      [salad.menuItemId, 1],
      [pizza.menuItemId, 2],
      [soup.menuItemId, 1],
      [salad.menuItemId, 2],
    ]);
    expect(read).toMatchObject({ status: 'PENDING', tableLabel: 'T11', note: 'Window seat', totalPrice: 466.25 });
    expect(read.statusHistory).toEqual([{ toStatus: 'PENDING', changedBy: read.createdBy, changedAt: read.createdAt }]);
  });
});
