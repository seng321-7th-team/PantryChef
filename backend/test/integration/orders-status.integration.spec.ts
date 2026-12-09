import { Logger } from '@nestjs/common';
import type { TestingModule } from '@nestjs/testing';
import { sql, type ControlledTransaction, type Kysely } from 'kysely';
import type { AuthenticatedUser } from '../../src/auth/authenticated-user';
import { ProblemException, type ProblemDetails } from '../../src/common/problem/problem-details';
import type { Database, Role } from '../../src/database/database.types';
import { InventoryService } from '../../src/inventory/inventory.service';
import type { CreateOrderDto } from '../../src/orders/dto/create-order.dto';
import type { OrderStatusUpdateDto } from '../../src/orders/dto/order-status-update.dto';
import { IdempotencyService, updateOrderStatusScope } from '../../src/orders/idempotency/idempotency.service';
import { requestHash } from '../../src/orders/idempotency/request-hash';
import { OrderQueriesService } from '../../src/orders/order-queries.service';
import { OrderStatusService } from '../../src/orders/order-status.service';
import type { Order } from '../../src/orders/order.types';
import { OrdersModule } from '../../src/orders/orders.module';
import { OrdersService } from '../../src/orders/orders.service';
import { insertIngredient, insertUser } from '../support/fixtures';
import { apiKysely, compileOrderCreation, insertOrderableMenuItem, orderTableCounts, stockOf, type OrderTableCounts } from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';
import { waitUntilLockWaiters } from '../support/wait-for-lock';

/**
 * Status changes `PENDING → PREPARING → READY` (`OrderStatusService.updateStatus`, S3-17, #146) on a
 * real PostgreSQL server, with the real idempotency, reservation, inventory and order services.
 * Orders are created through `OrdersService.createOrder` (S3-16), so every order has the
 * reservations and RESERVE movements a real one has.
 *
 * The services share a pool of their own (8 connections, more than any test runs at once) whose
 * `application_name` lets the barriers count its connections that wait for a lock; the test's own
 * pool seeds data, holds locks and observes pg_stat_activity. No test sleeps for a fixed time.
 * Cancellations (S3-18) are tested in orders-status-cancel.integration.spec.ts, the HTTP layer in
 * orders-status-http.integration.spec.ts.
 */

const LABEL = 'orders_status';
const APP_NAME = `pc_orders_status_${process.pid}`;

/** What one call ended with; never rejects for a contract error. */
interface Outcome {
  status: number;
  replayed?: boolean;
  body?: Order;
  problem?: ProblemDetails;
}

describeWithDatabase('PATCH /orders/{orderId}/status flow on PostgreSQL (S3-17, OrderStatusService)', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let moduleRef: TestingModule;
  let orders: OrdersService;
  let status: OrderStatusService;
  const users = { waiter: '', chef: '', otherChef: '', manager: '' };
  let keys = 0;
  const open: ControlledTransaction<Database>[] = [];

  beforeAll(async () => {
    database = await createTestDatabase(LABEL);
    db = database.db;
    moduleRef = await compileOrderCreation(apiKysely(LABEL, { maxConnections: 8, applicationName: APP_NAME }), [OrdersModule]);
    orders = moduleRef.get(OrdersService);
    status = moduleRef.get(OrderStatusService);
    users.waiter = await insertUser(db, 'WAITER');
    users.chef = await insertUser(db, 'CHEF');
    users.otherChef = await insertUser(db, 'CHEF');
    users.manager = await insertUser(db, 'MANAGER');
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

  function nextKey(prefix = 'status-key'): string {
    keys += 1;
    return `${prefix}-${String(keys).padStart(4, '0')}`;
  }

  function actor(role: Role, id?: string): AuthenticatedUser {
    const byRole = { WAITER: users.waiter, CHEF: users.chef, MANAGER: users.manager };
    return { id: id ?? byRole[role], role, permissions: [] };
  }

  async function change(orderId: string, update: OrderStatusUpdateDto, options: { user?: AuthenticatedUser; key?: string } = {}): Promise<Outcome> {
    try {
      const result = await status.updateStatus({
        user: options.user ?? actor('CHEF'),
        orderId,
        ...(options.key !== undefined && { idempotencyKey: options.key }),
        update,
      });
      return { status: result.status, replayed: result.replayed, body: result.body as Order };
    } catch (error) {
      if (error instanceof ProblemException) {
        return { status: error.getStatus(), problem: error.toProblem() };
      }
      throw error;
    }
  }

  async function createOrder(order: CreateOrderDto): Promise<Order> {
    const result = await orders.createOrder({ userId: users.waiter, idempotencyKey: nextKey('order-key'), order });
    return result.body as Order;
  }

  /** An ingredient and a menu item whose current recipe needs `quantity` of it per portion. */
  async function dish(onHand: number | string, quantity = '1'): Promise<{ ingredientId: string; menuItemId: string }> {
    const ingredientId = await insertIngredient(db, { onHand, unit: 'piece' });
    const menuItemId = await insertOrderableMenuItem(db, { updatedBy: users.manager, lines: [{ ingredientId, quantity }] });
    return { ingredientId, menuItemId };
  }

  /** A PENDING order of one portion of `menuItemId`. */
  function orderOf(menuItemId: string, quantity = 1): Promise<Order> {
    return createOrder({ items: [{ menuItemId, quantity }] });
  }

  /** Locks the order row FOR UPDATE in a transaction of the test, so status changes queue behind it. */
  async function holdOrder(orderId: string): Promise<ControlledTransaction<Database>> {
    const trx = await db.startTransaction().execute();
    open.push(trx);
    await trx.selectFrom('orders').select('status').where('id', '=', orderId).forUpdate().execute();
    return trx;
  }

  async function holdStock(ingredientId: string): Promise<ControlledTransaction<Database>> {
    const trx = await db.startTransaction().execute();
    open.push(trx);
    await trx.selectFrom('inventory').select('on_hand').where('ingredient_id', '=', ingredientId).forUpdate().execute();
    return trx;
  }

  function delta(before: OrderTableCounts, after: OrderTableCounts): Partial<OrderTableCounts> {
    return Object.fromEntries(Object.entries(after).map(([table, count]) => [table, count - before[table as keyof OrderTableCounts]]));
  }

  async function stockNumbers(ingredientId: string): Promise<[number, number, number]> {
    const stock = await stockOf(db, ingredientId);
    return [Number(stock.on_hand), Number(stock.reserved), Number(stock.available)];
  }

  function movementsOf(orderId: string, type: 'RESERVE' | 'CONSUME' | 'RELEASE') {
    return db
      .selectFrom('stock_movements as m')
      .innerJoin('reservations as r', 'r.id', 'm.reservation_id')
      .innerJoin('order_items as oi', 'oi.id', 'r.order_item_id')
      .select(['m.ingredient_id', 'm.reservation_id', 'm.quantity', 'm.on_hand_after', 'm.reserved_after', 'm.performed_by', 'm.created_at', 'oi.line_no'])
      .where('m.order_id', '=', orderId)
      .where('m.type', '=', type)
      .orderBy('m.ingredient_id')
      .orderBy('oi.line_no')
      .execute();
  }

  function reservationsOf(orderId: string) {
    return db.selectFrom('reservations').select(['id', 'status', 'resolved_at']).where('order_id', '=', orderId).execute();
  }

  function orderRow(orderId: string) {
    return db.selectFrom('orders').selectAll().where('id', '=', orderId).executeTakeFirstOrThrow();
  }

  it('1. PREPARING: reservations CONSUMED, on_hand and reserved fall by the same numeric amounts, CONSUME movements in item order', async () => {
    const flour = await insertIngredient(db, { name: 'Status Flour', unit: 'g', onHand: '1000.5' });
    const milk = await insertIngredient(db, { name: 'Status Milk', unit: 'ml', onHand: 10 });
    const pizza = await insertOrderableMenuItem(db, { updatedBy: users.manager, lines: [{ ingredientId: flour, quantity: '200.25' }] });
    const pancake = await insertOrderableMenuItem(db, {
      updatedBy: users.manager,
      lines: [
        { ingredientId: flour, quantity: '0.1' },
        { ingredientId: milk, quantity: '0.3' },
      ],
    });
    // Another PENDING order keeps its reservations: only this order's are consumed.
    const other = await createOrder({ items: [{ menuItemId: pancake, quantity: 1 }] });
    const order = await createOrder({ items: [{ menuItemId: pizza, quantity: 2 }, { menuItemId: pancake, quantity: 3 }] });
    expect(await stockNumbers(flour)).toEqual([1000.5, 400.9, 599.6]);
    expect(await stockNumbers(milk)).toEqual([10, 1.2, 8.8]);
    const before = await orderTableCounts(db);

    const outcome = await change(order.id, { status: 'PREPARING' });

    expect(outcome).toMatchObject({ status: 200, replayed: false, body: { id: order.id, status: 'PREPARING' } });
    // available does not change a second time: it fell when the order was created.
    expect(await stockNumbers(flour)).toEqual([599.7, 0.1, 599.6]);
    expect(await stockNumbers(milk)).toEqual([9.1, 0.3, 8.8]);
    expect(delta(before, await orderTableCounts(db))).toEqual({
      orders: 0,
      order_items: 0,
      order_status_history: 1,
      reservations: 0,
      stock_movements: 3,
      idempotency_records: 0,
    });

    const consumed = await movementsOf(order.id, 'CONSUME');
    const reserved = await movementsOf(order.id, 'RESERVE');
    expect(consumed.map((m) => m.reservation_id).sort()).toEqual(reserved.map((m) => m.reservation_id).sort());
    const byIngredient = (ingredientId: string) =>
      consumed
        .filter((m) => m.ingredient_id === ingredientId)
        .map((m) => [m.line_no, Number(m.quantity), Number(m.on_hand_after), Number(m.reserved_after)]);
    expect(byIngredient(flour)).toEqual([
      [1, -400.5, 600, 0.4],
      [2, -0.3, 599.7, 0.1],
    ]);
    expect(byIngredient(milk)).toEqual([[2, -0.9, 9.1, 0.3]]);
    expect(new Set(consumed.map((m) => m.performed_by))).toEqual(new Set([users.chef]));

    const row = await orderRow(order.id);
    expect(row).toMatchObject({ status: 'PREPARING', ready_at: null, cancelled_at: null, previous_status: null });
    expect(row.preparation_started_at).toEqual(row.updated_at);
    const resolved = await reservationsOf(order.id);
    expect(resolved.map((r) => r.status)).toEqual(['CONSUMED', 'CONSUMED', 'CONSUMED']);
    // The reservations and movements take the transaction's now(); the order and its history take
    // clock_timestamp() read after the order lock, so they are never earlier.
    for (const reservation of resolved) {
      expect(reservation.resolved_at?.getTime()).toBeLessThanOrEqual(row.preparation_started_at?.getTime() ?? Number.NaN);
    }
    for (const movement of consumed) {
      expect(movement.created_at.getTime()).toBeLessThanOrEqual(row.preparation_started_at?.getTime() ?? Number.NaN);
    }
    expect((await reservationsOf(other.id)).map((r) => r.status)).toEqual(['ACTIVE', 'ACTIVE']);

    expect(outcome.body?.preparationStartedAt).toBe(row.preparation_started_at?.toISOString());
    expect(outcome.body?.statusHistory).toEqual([
      expect.objectContaining({ toStatus: 'PENDING', changedBy: expect.objectContaining({ id: users.waiter }) }),
      { fromStatus: 'PENDING', toStatus: 'PREPARING', changedBy: expect.objectContaining({ id: users.chef }), changedAt: row.preparation_started_at?.toISOString() },
    ]);
  });

  describe('2. exactly once under concurrency', () => {
    it('two concurrent PREPARING requests without a key: one 200, one 409; stock deducted once', async () => {
      const { ingredientId, menuItemId } = await dish(5);
      const order = await orderOf(menuItemId, 2);
      const before = await orderTableCounts(db);

      const holder = await holdOrder(order.id);
      const attempts = [change(order.id, { status: 'PREPARING' }), change(order.id, { status: 'PREPARING' }, { user: actor('CHEF', users.otherChef) })];
      await waitUntilLockWaiters(db, APP_NAME, 2, { pending: attempts });
      await holder.commit().execute();
      const outcomes = await Promise.all(attempts);

      expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([200, 409]);
      const conflict = outcomes.find((outcome) => outcome.status === 409);
      expect(conflict?.problem).toMatchObject({
        code: 'INVALID_STATUS_TRANSITION',
        detail: `Order ${order.orderNumber} is already PREPARING; stock was not deducted again.`,
      });
      expect(await stockNumbers(ingredientId)).toEqual([3, 0, 3]);
      expect(delta(before, await orderTableCounts(db))).toMatchObject({ order_status_history: 1, stock_movements: 1, idempotency_records: 0 });
    });

    it('two concurrent PREPARING requests with the same key: 200 and its replay; stock deducted once', async () => {
      const { ingredientId, menuItemId } = await dish(5);
      const order = await orderOf(menuItemId, 2);
      const before = await orderTableCounts(db);
      const key = nextKey();

      const holder = await holdOrder(order.id);
      const first = change(order.id, { status: 'PREPARING' }, { key });
      await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [first] });
      const second = change(order.id, { status: 'PREPARING' }, { key }); // waits for the first transaction's key
      await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [first, second] });
      await holder.commit().execute();
      const [a, b] = await Promise.all([first, second]);

      expect(a).toMatchObject({ status: 200, replayed: false });
      expect(b).toMatchObject({ status: 200, replayed: true });
      expect(b.body).toEqual(a.body);
      expect(await stockNumbers(ingredientId)).toEqual([3, 0, 3]);
      expect(delta(before, await orderTableCounts(db))).toMatchObject({ order_status_history: 1, stock_movements: 1, idempotency_records: 1 });
    });
  });

  it('3. in sequence: the same key replays, no key gets 409, another body with the key gets 422; none deducts again', async () => {
    const { ingredientId, menuItemId } = await dish(5);
    const order = await orderOf(menuItemId, 2);
    const key = nextKey();

    const first = await change(order.id, { status: 'PREPARING' }, { key });
    const afterFirst = await orderTableCounts(db);
    const replay = await change(order.id, { status: 'PREPARING' }, { key });
    const withoutKey = await change(order.id, { status: 'PREPARING' });
    const otherBody = await change(order.id, { status: 'PREPARING', reason: 'Again' }, { key });

    expect(first).toMatchObject({ status: 200, replayed: false });
    expect(replay).toEqual({ status: 200, replayed: true, body: first.body });
    expect(withoutKey.problem).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });
    expect(otherBody.problem).toMatchObject({ status: 422, code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(await stockNumbers(ingredientId)).toEqual([3, 0, 3]);
    expect(delta(afterFirst, await orderTableCounts(db))).toEqual({
      orders: 0,
      order_items: 0,
      order_status_history: 0,
      reservations: 0,
      stock_movements: 0,
      idempotency_records: 0,
    });

    // The saved response stays what it was, even after the order moved on.
    await change(order.id, { status: 'READY' });
    await expect(change(order.id, { status: 'PREPARING' }, { key })).resolves.toEqual({ status: 200, replayed: true, body: first.body });
  });

  it('3b. keys are scoped to the user and the order: the same key elsewhere is a new request', async () => {
    const { menuItemId } = await dish(10);
    const order = await orderOf(menuItemId);
    const another = await orderOf(menuItemId);
    const key = nextKey();

    await expect(change(order.id, { status: 'PREPARING' }, { key })).resolves.toMatchObject({ status: 200, replayed: false });
    // Another order: its own scope, so this is a new request.
    await expect(change(another.id, { status: 'PREPARING' }, { key })).resolves.toMatchObject({ status: 200, replayed: false });
    // Another chef on the first order: no replay, the order is already PREPARING.
    await expect(change(order.id, { status: 'PREPARING' }, { key, user: actor('CHEF', users.otherChef) })).resolves.toMatchObject({
      status: 409,
      problem: { code: 'INVALID_STATUS_TRANSITION' },
    });
    const scopes = await db.selectFrom('idempotency_records').select('operation_scope').where('idempotency_key', '=', key).execute();
    expect(scopes.map((record) => record.operation_scope).sort()).toEqual(
      [`PATCH /orders/${order.id}/status`, `PATCH /orders/${another.id}/status`].sort(),
    );
  });

  it('4. READY: no stock movement and ready_at set; PENDING → READY and READY → READY are 409', async () => {
    const { ingredientId, menuItemId } = await dish(5);
    const order = await orderOf(menuItemId, 2);

    const tooEarly = await change(order.id, { status: 'READY' });
    expect(tooEarly.problem).toMatchObject({
      status: 409,
      code: 'INVALID_STATUS_TRANSITION',
      detail: `Order ${order.orderNumber} is PENDING; it cannot change to READY.`,
    });

    await change(order.id, { status: 'PREPARING' });
    const stock = await stockNumbers(ingredientId);
    const before = await orderTableCounts(db);
    const ready = await change(order.id, { status: 'READY' }, { key: nextKey() });

    expect(ready).toMatchObject({ status: 200, body: { status: 'READY' } });
    expect(await stockNumbers(ingredientId)).toEqual(stock);
    expect(delta(before, await orderTableCounts(db))).toMatchObject({ order_status_history: 1, stock_movements: 0, idempotency_records: 1 });
    const row = await orderRow(order.id);
    expect(row.ready_at).toEqual(row.updated_at);
    expect(row.ready_at?.getTime()).toBeGreaterThanOrEqual(row.preparation_started_at?.getTime() ?? Number.NaN);
    expect(ready.body?.statusHistory.map((entry) => [entry.fromStatus, entry.toStatus])).toEqual([
      [undefined, 'PENDING'],
      ['PENDING', 'PREPARING'],
      ['PREPARING', 'READY'],
    ]);

    await expect(change(order.id, { status: 'READY' })).resolves.toMatchObject({ status: 409, problem: { detail: `Order ${order.orderNumber} is already READY.` } });
    await expect(change(order.id, { status: 'PREPARING' })).resolves.toMatchObject({ status: 409 });
  });

  describe('5. lock order K13: orders FOR UPDATE, then inventory FOR UPDATE in ascending ingredient id', () => {
    let warn: jest.SpyInstance;

    beforeEach(() => {
      warn = jest.spyOn(Logger.prototype, 'warn');
    });

    afterEach(() => {
      warn.mockRestore();
    });

    it('PREPARING, a stock adjustment (#162) and a new order on the same stock rows all finish, without a deadlock', async () => {
      // Two ingredients, so PREPARING holds the first stock row while it waits for the second.
      const first = await insertIngredient(db, { unit: 'piece', onHand: 20 });
      const second = await insertIngredient(db, { unit: 'piece', onHand: 20 });
      const [low, high] = [first, second].sort();
      const menuItemId = await insertOrderableMenuItem(db, {
        updatedBy: users.manager,
        lines: [
          { ingredientId: low, quantity: '2' },
          { ingredientId: high, quantity: '3' },
        ],
      });
      const order = await orderOf(menuItemId);
      const inventory = moduleRef.get(InventoryService, { strict: false });

      const holder = await holdStock(high);
      const preparing = change(order.id, { status: 'PREPARING' });
      await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [preparing] }); // holds orders and `low`, waits for `high`
      const adjustment = inventory.adjustStock({ ingredientId: low, quantityDelta: 5, reason: 'PURCHASE_RECEIVED' }, users.manager);
      const newOrder = orders.createOrder({ userId: users.waiter, idempotencyKey: nextKey('order-key'), order: { items: [{ menuItemId, quantity: 1 }] } });
      await waitUntilLockWaiters(db, APP_NAME, 3, { pending: [preparing, adjustment, newOrder] });
      await holder.commit().execute();

      await expect(preparing).resolves.toMatchObject({ status: 200 });
      await expect(adjustment).resolves.toMatchObject({ type: 'ADJUSTMENT', quantity: 5 });
      await expect(newOrder).resolves.toMatchObject({ status: 201 });
      expect(warn).not.toHaveBeenCalled(); // runInTransaction logs every deadlock retry
      // low: 20 - 2 consumed + 5 adjusted, 2 reserved by the new order; high: 20 - 3 consumed, 3 reserved.
      expect(await stockNumbers(low)).toEqual([23, 2, 21]);
      expect(await stockNumbers(high)).toEqual([17, 3, 14]);
    });
  });

  it('9. a failed request writes nothing: no history, movement, reservation change or key', async () => {
    const { ingredientId, menuItemId } = await dish(5);
    const pending = await orderOf(menuItemId);
    const preparing = await orderOf(menuItemId);
    await change(preparing.id, { status: 'PREPARING' });
    const missing = '00000000-0000-4000-8000-000000000404';
    const reusedKey = nextKey();
    await change(preparing.id, { status: 'READY' }, { key: reusedKey });
    const before = await orderTableCounts(db);
    const stock = await stockNumbers(ingredientId);
    const rows = [await orderRow(pending.id), await orderRow(preparing.id)];

    const failures = [
      await change(missing, { status: 'PREPARING' }, { key: nextKey() }),
      await change(pending.id, { status: 'PREPARING' }, { key: nextKey(), user: actor('WAITER') }),
      await change(pending.id, { status: 'READY' }, { key: nextKey(), user: actor('MANAGER') }),
      await change(pending.id, { status: 'READY' }, { key: nextKey() }),
      await change(preparing.id, { status: 'PREPARING' }, { key: nextKey() }),
      await change(preparing.id, { status: 'PREPARING' }, { key: reusedKey }),
    ];

    expect(failures.map((failure) => [failure.status, failure.problem?.code])).toEqual([
      [404, 'RESOURCE_NOT_FOUND'],
      [403, 'FORBIDDEN'],
      [403, 'FORBIDDEN'],
      [409, 'INVALID_STATUS_TRANSITION'],
      [409, 'INVALID_STATUS_TRANSITION'],
      [422, 'IDEMPOTENCY_KEY_REUSED'],
    ]);
    expect(delta(before, await orderTableCounts(db))).toEqual({
      orders: 0,
      order_items: 0,
      order_status_history: 0,
      reservations: 0,
      stock_movements: 0,
      idempotency_records: 0,
    });
    expect(await stockNumbers(ingredientId)).toEqual(stock);
    expect([await orderRow(pending.id), await orderRow(preparing.id)]).toEqual(rows);
    expect((await reservationsOf(pending.id)).map((r) => r.status)).toEqual(['ACTIVE']);
  });

  it('10. the response equals the GET /orders/{orderId} body read afterwards, a sent reason in the history', async () => {
    const { menuItemId } = await dish(5);
    const order = await createOrder({ tableLabel: 'T10', note: 'Window', items: [{ menuItemId, quantity: 1, note: 'Well done' }] });

    const preparing = await change(order.id, { status: 'PREPARING', reason: 'Rush order' });

    const fromGet = await moduleRef.get(OrderQueriesService, { strict: false }).getOrder(order.id);
    expect(preparing.body).toEqual(fromGet);
    expect(fromGet.statusHistory[1]).toMatchObject({ fromStatus: 'PENDING', toStatus: 'PREPARING', reason: 'Rush order' });
  });

  it('11. the history follows the order of the order lock: READY starts first, waits at its key claim while PREPARING commits', async () => {
    const { ingredientId, menuItemId } = await dish(5);
    const order = await orderOf(menuItemId, 2);
    const key = nextKey();
    const ready: OrderStatusUpdateDto = { status: 'READY' };

    // A helper connection holds the key's claim uncommitted, so the READY transaction (and its start time)
    // begins first but cannot reach the order lock: the claim is its first statement.
    const helper = await db.startTransaction().execute();
    open.push(helper);
    const claim = await moduleRef
      .get(IdempotencyService, { strict: false })
      .claim(helper, { userId: users.chef, scope: updateOrderStatusScope(order.id), key, requestHash: requestHash(ready) });
    expect(claim).toEqual({ outcome: 'claimed' });
    const readyRequest = change(order.id, ready, { key });
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [readyRequest] });

    const preparing = await change(order.id, { status: 'PREPARING' });
    expect(preparing).toMatchObject({ status: 200, body: { status: 'PREPARING' } });
    await helper.rollback().execute();
    const outcome = await readyRequest;

    expect(outcome).toMatchObject({ status: 200, replayed: false, body: { id: order.id, status: 'READY' } });
    const sequence = (body?: Order) => body?.statusHistory.map((entry) => [entry.fromStatus, entry.toStatus]);
    const expected = [
      [undefined, 'PENDING'],
      ['PENDING', 'PREPARING'],
      ['PREPARING', 'READY'],
    ];
    expect(sequence(outcome.body)).toEqual(expected);
    const fromGet = await moduleRef.get(OrderQueriesService, { strict: false }).getOrder(order.id);
    expect(fromGet.statusHistory).toEqual(outcome.body?.statusHistory);
    expect(sequence(fromGet)).toEqual(expected);
    // Compared in the database, in microseconds: the JSON timestamps only have milliseconds.
    const stored = await sql<{ rising: boolean | null }>`
      SELECT changed_at > lag(changed_at) OVER (ORDER BY step) AS rising
      FROM (SELECT changed_at, array_position(ARRAY['PENDING', 'PREPARING', 'READY'], to_status::text) AS step
            FROM order_status_history WHERE order_id = ${order.id}) AS history
      ORDER BY step`.execute(db);
    expect(stored.rows.map((row) => row.rising)).toEqual([null, true, true]);
    // One deduction, made by PREPARING.
    expect(await stockNumbers(ingredientId)).toEqual([3, 0, 3]);
  });
});
