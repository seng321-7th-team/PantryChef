import { Logger } from '@nestjs/common';
import type { TestingModule } from '@nestjs/testing';
import { sql, type ControlledTransaction, type Kysely } from 'kysely';
import type { AuthenticatedUser } from '../../src/auth/authenticated-user';
import { ProblemException, type ProblemDetails } from '../../src/common/problem/problem-details';
import type { Database, Permission, Role } from '../../src/database/database.types';
import type { CreateOrderDto } from '../../src/orders/dto/create-order.dto';
import { IdempotencyCleanupModule } from '../../src/orders/idempotency/idempotency-cleanup.module';
import { IdempotencyCleanupService } from '../../src/orders/idempotency/idempotency-cleanup.service';
import type { OrderStatusUpdateDto } from '../../src/orders/dto/order-status-update.dto';
import { OrderStatusService } from '../../src/orders/order-status.service';
import type { Order } from '../../src/orders/order.types';
import { OrdersModule } from '../../src/orders/orders.module';
import { OrdersService } from '../../src/orders/orders.service';
import { insertIngredient, insertUser } from '../support/fixtures';
import { apiKysely, compileOrderCreation, insertOrderableMenuItem, orderTableCounts, stockOf, type OrderTableCounts } from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';
import { waitUntilLockWaiters } from '../support/wait-for-lock';

/**
 * Regression tests of the order lifecycle and its idempotency (S4-17, #286) on a real PostgreSQL
 * server. They cover the paths the earlier suites leave open; the paths those suites already
 * cover are not repeated here:
 *
 * - orders-create.integration.spec.ts: the last stock under 10 concurrent orders, keys under
 *   concurrency and after a rollback, the lock order of order creation;
 * - orders-status.integration.spec.ts: a single deduction under concurrent PREPARING requests,
 *   replays and the K13 lock order;
 * - orders-status-cancel.integration.spec.ts: PENDING and late cancellations one at a time, the
 *   PREPARING / PENDING cancellation race, the TC-15 rollback.
 *
 * The services run in OrderCreationModule, OrdersModule and IdempotencyCleanupModule with their
 * production bindings
 * (order-fixtures.ts) over a pool of their own whose `application_name` the lock barriers count;
 * the test's own pool seeds data, holds locks and observes pg_stat_activity. No test sleeps for a
 * fixed time. Stock is compared as PostgreSQL `numeric` text (`stockOf`).
 */

const LABEL = 'orders_lifecycle';
const APP_NAME = `pc_orders_lifecycle_${process.pid}`;

/** What one service call ended with; never rejects for a contract error. */
interface Outcome {
  status: number;
  replayed?: boolean;
  body?: Order;
  problem?: ProblemDetails;
}

type Counts = OrderTableCounts & { audit_logs: number };

describeWithDatabase('Order lifecycle and idempotency regressions on PostgreSQL (S4-17)', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let moduleRef: TestingModule;
  let orders: OrdersService;
  let status: OrderStatusService;
  let cleanup: IdempotencyCleanupService;
  const users = { waiter: '', lateWaiter: '', chef: '', manager: '' };
  let keys = 0;
  const open: ControlledTransaction<Database>[] = [];

  beforeAll(async () => {
    database = await createTestDatabase(LABEL);
    db = database.db;
    moduleRef = await compileOrderCreation(apiKysely(LABEL, { maxConnections: 8, applicationName: APP_NAME }), [OrdersModule, IdempotencyCleanupModule]);
    orders = moduleRef.get(OrdersService);
    cleanup = moduleRef.get(IdempotencyCleanupService);
    status = moduleRef.get(OrderStatusService);
    users.waiter = await insertUser(db, 'WAITER');
    users.lateWaiter = await insertUser(db, 'WAITER');
    users.chef = await insertUser(db, 'CHEF');
    users.manager = await insertUser(db, 'MANAGER');
  });

  afterEach(async () => {
    // A failed test must not leave a lock behind for the next one.
    for (const trx of open.splice(0)) {
      if (!trx.isCommitted && !trx.isRolledBack) {
        await trx.rollback().execute();
      }
    }
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await moduleRef?.close();
    await database?.destroy();
  });

  function nextKey(prefix = 'lifecycle-key'): string {
    keys += 1;
    return `${prefix}-${String(keys).padStart(4, '0')}`;
  }

  /** A user of `role` without permissions. */
  function as(role: Role): AuthenticatedUser {
    const byRole = { WAITER: users.waiter, CHEF: users.chef, MANAGER: users.manager };
    return { id: byRole[role], role, permissions: [] };
  }

  /** A waiter with `ORDER_LATE_CANCEL` (ADR-006). */
  function lateWaiter(): AuthenticatedUser {
    const permissions: Permission[] = ['ORDER_LATE_CANCEL'];
    return { id: users.lateWaiter, role: 'WAITER', permissions };
  }

  async function change(orderId: string, update: OrderStatusUpdateDto, user: AuthenticatedUser, key?: string): Promise<Outcome> {
    try {
      const result = await status.updateStatus({ user, orderId, ...(key !== undefined && { idempotencyKey: key }), update });
      return { status: result.status, replayed: result.replayed, body: result.body as Order };
    } catch (error) {
      if (error instanceof ProblemException) {
        return { status: error.getStatus(), problem: error.toProblem() };
      }
      throw error;
    }
  }

  /** An ingredient with `onHand` and a menu item whose current recipe needs 1 of it per portion. */
  async function dish(onHand: number | string): Promise<{ ingredientId: string; menuItemId: string }> {
    const ingredientId = await insertIngredient(db, { onHand, unit: 'piece' });
    const menuItemId = await insertOrderableMenuItem(db, { updatedBy: users.manager, lines: [{ ingredientId, quantity: '1' }] });
    return { ingredientId, menuItemId };
  }

  /** A PENDING order of `portions` × the dish, created through OrdersService. */
  async function pendingOrder(onHand: number | string, portions = 1): Promise<{ ingredientId: string; menuItemId: string; order: Order }> {
    const { ingredientId, menuItemId } = await dish(onHand);
    const result = await orders.createOrder({ userId: users.waiter, idempotencyKey: nextKey('order-key'), order: { items: [{ menuItemId, quantity: portions }] } });
    return { ingredientId, menuItemId, order: result.body as Order };
  }

  /** One `OrdersService.createOrder` call by the waiter (`POST /orders`). */
  async function create(key: string, order: CreateOrderDto): Promise<Outcome> {
    try {
      const result = await orders.createOrder({ userId: users.waiter, idempotencyKey: key, order });
      return { status: result.status, replayed: result.replayed, body: result.body as Order };
    } catch (error) {
      if (error instanceof ProblemException) {
        return { status: error.getStatus(), problem: error.toProblem() };
      }
      throw error;
    }
  }

  /** The stored records of `key` (any user, any scope). */
  function keyRecords(key: string): Promise<Array<{ operation_scope: string; state: string }>> {
    return db.selectFrom('idempotency_records').select(['operation_scope', 'state']).where('idempotency_key', '=', key).execute();
  }

  /** A PREPARING order: created, then prepared by the chef. */
  async function preparingOrder(onHand: number | string, portions = 1): Promise<{ ingredientId: string; order: Order }> {
    const { ingredientId, order } = await pendingOrder(onHand, portions);
    expect(await change(order.id, { status: 'PREPARING' }, as('CHEF'))).toMatchObject({ status: 200 });
    return { ingredientId, order };
  }

  /** Locks the order row FOR UPDATE in a transaction of the test, so status changes queue behind it. */
  async function holdOrder(orderId: string): Promise<ControlledTransaction<Database>> {
    const trx = await db.startTransaction().execute();
    open.push(trx);
    await trx.selectFrom('orders').select('status').where('id', '=', orderId).forUpdate().execute();
    return trx;
  }

  /** Locks the stock row FOR UPDATE in a transaction of the test, so orders and cancellations queue behind it. */
  async function holdStock(ingredientId: string): Promise<ControlledTransaction<Database>> {
    const trx = await db.startTransaction().execute();
    open.push(trx);
    await trx.selectFrom('inventory').select('on_hand').where('ingredient_id', '=', ingredientId).forUpdate().execute();
    return trx;
  }

  async function counts(): Promise<Counts> {
    const { total } = await db
      .selectFrom('audit_logs')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .executeTakeFirstOrThrow();
    return { ...(await orderTableCounts(db)), audit_logs: Number(total) };
  }

  function delta(before: Counts, after: Counts): Record<string, number> {
    return Object.fromEntries(Object.entries(after).map(([table, count]) => [table, count - before[table as keyof Counts]]));
  }

  /** Every table unchanged except those named in `changed`. */
  function onlyChanged(changed: Partial<Counts>): Record<string, number> {
    return {
      orders: 0,
      order_items: 0,
      order_status_history: 0,
      reservations: 0,
      stock_movements: 0,
      idempotency_records: 0,
      audit_logs: 0,
      ...changed,
    };
  }

  /** `[from, to]` of the order's history, oldest first. */
  async function historyOf(orderId: string): Promise<Array<[string | null, string]>> {
    const rows = await db
      .selectFrom('order_status_history')
      .select(['from_status', 'to_status'])
      .where('order_id', '=', orderId)
      .orderBy('changed_at')
      .execute();
    return rows.map((row) => [row.from_status, row.to_status]);
  }

  function auditActionsOf(orderId: string): Promise<Array<{ action: string; actor_id: string; previous_status: string | null }>> {
    return db.selectFrom('audit_logs').select(['action', 'actor_id', 'previous_status']).where('entity_id', '=', orderId).orderBy('occurred_at').execute();
  }

  function movementTypesOf(orderId: string): Promise<Array<{ type: string }>> {
    return db.selectFrom('stock_movements').select('type').where('order_id', '=', orderId).orderBy('created_at').execute();
  }

  function reservationStatusesOf(orderId: string): Promise<string[]> {
    return db
      .selectFrom('reservations')
      .select('status')
      .where('order_id', '=', orderId)
      .execute()
      .then((rows) => rows.map((row) => row.status));
  }

  function orderStatus(orderId: string): Promise<string> {
    return db
      .selectFrom('orders')
      .select('status')
      .where('id', '=', orderId)
      .executeTakeFirstOrThrow()
      .then((row) => row.status);
  }

  /** Starts `first`, waits until it queues behind `holder`, then does the same with `second`, and releases the holder. */
  async function race(holder: ControlledTransaction<Database>, first: () => Promise<Outcome>, second: () => Promise<Outcome>): Promise<[Outcome, Outcome]> {
    const a = first();
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [a] });
    const b = second();
    await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [a, b] });
    await holder.commit().execute();
    return Promise.all([a, b]);
  }

  it('1. the last stock comes back with a PENDING cancellation: the refused key then creates a new order with the same body', async () => {
    const { ingredientId, menuItemId } = await dish(1);
    const order: CreateOrderDto = { items: [{ menuItemId, quantity: 1 }] };
    const before = await counts();

    const first = await create(nextKey('order-key'), order);
    expect(first).toMatchObject({ status: 201, replayed: false });
    expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '1', reserved: '1', available: '0' });

    const refusedKey = nextKey('order-key');
    const refused = await create(refusedKey, order);
    expect(refused.problem).toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_STOCK',
      shortages: [{ ingredientId, required: 1, available: 0 }],
    });
    expect(await keyRecords(refusedKey)).toEqual([]);

    const firstId = first.body?.id ?? '';
    expect(await change(firstId, { status: 'CANCELLED' }, as('WAITER'))).toMatchObject({ status: 200, body: { status: 'CANCELLED' } });
    expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '1', reserved: '0', available: '1' });

    const retried = await create(refusedKey, order);

    expect(retried).toMatchObject({ status: 201, replayed: false, body: { status: 'PENDING' } });
    expect(retried.body?.id).not.toBe(firstId);
    expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '1', reserved: '1', available: '0' });
    expect(await keyRecords(refusedKey)).toEqual([{ operation_scope: 'POST /orders', state: 'COMPLETED' }]);
    expect(await reservationStatusesOf(firstId)).toEqual(['RELEASED']);
    expect(await reservationStatusesOf(retried.body?.id ?? '')).toEqual(['ACTIVE']);
    // Two orders (each with its creation entry), one cancellation; RESERVE, RELEASE, RESERVE.
    expect(delta(before, await counts())).toEqual({
      orders: 2,
      order_items: 2,
      order_status_history: 3,
      reservations: 2,
      stock_movements: 3,
      idempotency_records: 2,
      audit_logs: 1,
    });
  });

  describe('2. a new order queued on the stock row of a PENDING cancellation: the lock order decides, stock stays consistent', () => {
    it.each([
      { first: 'the cancellation', created: 201 },
      { first: 'the new order', created: 409 },
    ] as const)('$first first in the lock queue', async ({ first, created }) => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const { ingredientId, menuItemId, order } = await pendingOrder(1);
      expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '1', reserved: '1', available: '0' });
      const key = nextKey('order-key');
      const before = await counts();
      const cancel = () => change(order.id, { status: 'CANCELLED' }, as('WAITER'));
      const createOrder = () => create(key, { items: [{ menuItemId, quantity: 1 }] });

      // Both wait for the stock row; the cancellation already holds its order row (K13).
      const holder = await holdStock(ingredientId);
      const [cancelled, newOrder] =
        first === 'the cancellation' ? await race(holder, cancel, createOrder) : (await race(holder, createOrder, cancel)).reverse();

      expect(cancelled).toMatchObject({ status: 200, body: { status: 'CANCELLED', cancellation: { previousStatus: 'PENDING' } } });
      expect(await reservationStatusesOf(order.id)).toEqual(['RELEASED']);
      if (created === 201) {
        // The new order read the stock row after the cancellation committed.
        expect(newOrder).toMatchObject({ status: 201, replayed: false });
        expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '1', reserved: '1', available: '0' });
        expect(delta(before, await counts())).toEqual({
          orders: 1,
          order_items: 1,
          order_status_history: 2,
          reservations: 1,
          stock_movements: 2,
          idempotency_records: 1,
          audit_logs: 1,
        });
      } else {
        // The new order read the stock row before the cancellation, so it saw nothing available.
        expect(newOrder.problem).toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK', shortages: [{ ingredientId, required: 1, available: 0 }] });
        expect(await keyRecords(key)).toEqual([]);
        expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '1', reserved: '0', available: '1' });
        expect(delta(before, await counts())).toEqual(onlyChanged({ order_status_history: 1, stock_movements: 1, audit_logs: 1 }));
      }
      // No deadlock: neither transaction was rolled back and retried.
      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('3. two PENDING cancellations at the same time: exactly one cancels, the reservations are released once', () => {
    it.each<Role>(['WAITER', 'MANAGER'])('%s first in the lock queue', async (firstRole) => {
      const { ingredientId, order } = await pendingOrder(5, 2);
      expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '5', reserved: '2', available: '3' });
      const secondRole: Role = firstRole === 'WAITER' ? 'MANAGER' : 'WAITER';
      const before = await counts();

      const holder = await holdOrder(order.id);
      const [first, second] = await race(
        holder,
        () => change(order.id, { status: 'CANCELLED' }, as(firstRole)),
        () => change(order.id, { status: 'CANCELLED' }, as(secondRole)),
      );

      expect(first).toMatchObject({ status: 200, replayed: false, body: { status: 'CANCELLED', cancellation: { previousStatus: 'PENDING', late: false } } });
      expect(second.problem).toMatchObject({
        status: 409,
        code: 'INVALID_STATUS_TRANSITION',
        detail: `Order ${order.orderNumber} is already CANCELLED.`,
      });
      expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '5', reserved: '0', available: '5' });
      expect(delta(before, await counts())).toEqual(onlyChanged({ order_status_history: 1, stock_movements: 1, audit_logs: 1 }));
      expect(await historyOf(order.id)).toEqual([
        [null, 'PENDING'],
        ['PENDING', 'CANCELLED'],
      ]);
      expect(await movementTypesOf(order.id)).toEqual([{ type: 'RESERVE' }, { type: 'RELEASE' }]);
      expect(await reservationStatusesOf(order.id)).toEqual(['RELEASED']);
      expect(await auditActionsOf(order.id)).toEqual([{ action: 'ORDER_CANCELLED', actor_id: as(firstRole).id, previous_status: 'PENDING' }]);
    });
  });

  describe('4. two late cancellations at the same time: exactly one cancels, one audit entry, no stock change', () => {
    it.each(['MANAGER', 'WAITER with ORDER_LATE_CANCEL'])('%s first in the lock queue', async (first) => {
      const { ingredientId, order } = await preparingOrder(5, 2);
      const stock = await stockOf(db, ingredientId);
      expect(stock).toEqual({ on_hand: '3', reserved: '0', available: '3' });
      const cancellers = first === 'MANAGER' ? [as('MANAGER'), lateWaiter()] : [lateWaiter(), as('MANAGER')];
      const before = await counts();

      const holder = await holdOrder(order.id);
      const [winner, loser] = await race(
        holder,
        () => change(order.id, { status: 'CANCELLED', reason: 'Customer left' }, cancellers[0]),
        () => change(order.id, { status: 'CANCELLED', reason: 'Kitchen closed' }, cancellers[1]),
      );

      expect(winner).toMatchObject({
        status: 200,
        body: { status: 'CANCELLED', cancellation: { previousStatus: 'PREPARING', late: true, reason: 'Customer left', cancelledBy: { id: cancellers[0].id } } },
      });
      expect(loser.problem).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION', detail: `Order ${order.orderNumber} is already CANCELLED.` });
      // A late cancellation never restores consumed stock (ADR-006).
      expect(await stockOf(db, ingredientId)).toEqual(stock);
      expect(delta(before, await counts())).toEqual(onlyChanged({ order_status_history: 1, audit_logs: 1 }));
      expect(await movementTypesOf(order.id)).toEqual([{ type: 'RESERVE' }, { type: 'CONSUME' }]);
      expect(await auditActionsOf(order.id)).toEqual([{ action: 'ORDER_LATE_CANCELLED', actor_id: cancellers[0].id, previous_status: 'PREPARING' }]);
    });
  });

  describe('5. READY and a late cancellation at the same time: the lock order decides, stock never moves', () => {
    it.each([
      {
        first: 'READY',
        history: [
          [null, 'PENDING'],
          ['PENDING', 'PREPARING'],
          ['PREPARING', 'READY'],
          ['READY', 'CANCELLED'],
        ],
        historyRows: 2,
        previousStatus: 'READY',
      },
      {
        first: 'CANCELLED',
        history: [
          [null, 'PENDING'],
          ['PENDING', 'PREPARING'],
          ['PREPARING', 'CANCELLED'],
        ],
        historyRows: 1,
        previousStatus: 'PREPARING',
      },
    ] as const)('$first first in the lock queue', async ({ first, history, historyRows, previousStatus }) => {
      const { ingredientId, order } = await preparingOrder(5, 2);
      const stock = await stockOf(db, ingredientId);
      const before = await counts();
      const markReady = () => change(order.id, { status: 'READY' }, as('CHEF'));
      const cancel = () => change(order.id, { status: 'CANCELLED', reason: 'Customer left' }, as('MANAGER'));

      const holder = await holdOrder(order.id);
      const outcomes = first === 'READY' ? await race(holder, markReady, cancel) : (await race(holder, cancel, markReady)).reverse();
      const [ready, cancelled] = outcomes;

      if (first === 'READY') {
        expect(ready).toMatchObject({ status: 200, body: { status: 'READY' } });
      } else {
        expect(ready.problem).toMatchObject({
          status: 409,
          code: 'INVALID_STATUS_TRANSITION',
          detail: `Order ${order.orderNumber} is CANCELLED; it cannot change to READY.`,
        });
      }
      expect(cancelled).toMatchObject({ status: 200, body: { status: 'CANCELLED', cancellation: { previousStatus, late: true } } });
      expect(await historyOf(order.id)).toEqual(history);
      expect(await orderStatus(order.id)).toBe('CANCELLED');
      expect(await stockOf(db, ingredientId)).toEqual(stock);
      expect(delta(before, await counts())).toEqual(onlyChanged({ order_status_history: historyRows, audit_logs: 1 }));
      expect(await auditActionsOf(order.id)).toEqual([{ action: 'ORDER_LATE_CANCELLED', actor_id: users.manager, previous_status: previousStatus }]);
    });
  });
  it('6. a late cancellation with a key: the same key and body replay it, another reason is 422, no key is 409; nothing is written twice', async () => {
    const { ingredientId, order } = await preparingOrder(5, 2);
    const stock = await stockOf(db, ingredientId);
    const key = nextKey();
    const before = await counts();

    const first = await change(order.id, { status: 'CANCELLED', reason: 'Customer left' }, lateWaiter(), key);
    expect(first).toMatchObject({ status: 200, replayed: false, body: { status: 'CANCELLED', cancellation: { late: true, reason: 'Customer left' } } });
    const afterFirst = await counts();
    expect(delta(before, afterFirst)).toEqual(onlyChanged({ order_status_history: 1, idempotency_records: 1, audit_logs: 1 }));

    const replay = await change(order.id, { status: 'CANCELLED', reason: 'Customer left' }, lateWaiter(), key);
    const otherReason = await change(order.id, { status: 'CANCELLED', reason: 'Kitchen closed' }, lateWaiter(), key);
    const withoutKey = await change(order.id, { status: 'CANCELLED', reason: 'Customer left' }, lateWaiter());

    expect(replay).toEqual({ status: 200, replayed: true, body: first.body });
    expect(otherReason.problem).toMatchObject({ status: 422, code: 'IDEMPOTENCY_KEY_REUSED' });
    expect(withoutKey.problem).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION', detail: `Order ${order.orderNumber} is already CANCELLED.` });
    expect(delta(afterFirst, await counts())).toEqual(onlyChanged({}));
    expect(await historyOf(order.id)).toEqual([
      [null, 'PENDING'],
      ['PENDING', 'PREPARING'],
      ['PREPARING', 'CANCELLED'],
    ]);
    expect(await auditActionsOf(order.id)).toEqual([{ action: 'ORDER_LATE_CANCELLED', actor_id: users.lateWaiter, previous_status: 'PREPARING' }]);
    expect(await keyRecords(key)).toEqual([{ operation_scope: `PATCH /orders/${order.id}/status`, state: 'COMPLETED' }]);
    expect(await stockOf(db, ingredientId)).toEqual(stock);
  });

  it('7. PREPARING whose first attempt PostgreSQL ends with a deadlock (40P01) is rerun and deducts the stock exactly once', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { ingredientId, order } = await pendingOrder(5, 2);
    expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '5', reserved: '2', available: '3' });
    const before = await counts();

    // The test's transaction locks the stock row first; PREPARING locks the order row (K13) and
    // queues for the stock row. The test then asks for the order row: a lock cycle. The test's
    // transaction checks for deadlocks only after a minute, so PostgreSQL ends PREPARING's
    // attempt (after its deadlock_timeout), never the test's.
    const holder = await db.startTransaction().execute();
    open.push(holder);
    await sql`SET LOCAL deadlock_timeout = '1min'`.execute(holder);
    await holder.selectFrom('inventory').select('on_hand').where('ingredient_id', '=', ingredientId).forUpdate().execute();
    const prepare = change(order.id, { status: 'PREPARING' }, as('CHEF'));
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [prepare] });
    await holder.selectFrom('orders').select('status').where('id', '=', order.id).forUpdate().execute();
    // PREPARING's first attempt is rolled back; its second one queues for the order row.
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [prepare] });
    await holder.commit().execute();
    const outcome = await prepare;

    expect(warn.mock.calls).toEqual([['Transaction failed with SQLSTATE 40P01 on attempt 1 of 3; retrying.']]);
    expect(outcome).toMatchObject({ status: 200, replayed: false, body: { status: 'PREPARING' } });
    expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '3', reserved: '0', available: '3' });
    expect(await movementTypesOf(order.id)).toEqual([{ type: 'RESERVE' }, { type: 'CONSUME' }]);
    expect(await reservationStatusesOf(order.id)).toEqual(['CONSUMED']);
    expect(await historyOf(order.id)).toEqual([
      [null, 'PENDING'],
      ['PENDING', 'PREPARING'],
    ]);
    expect(delta(before, await counts())).toEqual(onlyChanged({ order_status_history: 1, stock_movements: 1 }));
  });
  it('8. a key older than 24 hours is removed by the cleanup: the same key and body then create a new order, not a replay (ADR-005)', async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const { ingredientId, menuItemId } = await dish(5);
    const order: CreateOrderDto = { items: [{ menuItemId, quantity: 1 }] };
    const key = nextKey('order-key');

    const first = await create(key, order);
    expect(first).toMatchObject({ status: 201, replayed: false });
    const firstId = first.body?.id ?? '';
    // Within 24 hours the key answers with the saved response.
    expect(await create(key, order)).toMatchObject({ status: 201, replayed: true, body: { id: firstId } });

    await db
      .updateTable('idempotency_records')
      .set({ created_at: sql<Date>`now() - interval '24 hours 1 second'` })
      .where('user_id', '=', users.waiter)
      .where('idempotency_key', '=', key)
      .execute();
    await expect(cleanup.runOnce()).resolves.toBe(1);
    expect(await keyRecords(key)).toEqual([]);

    const again = await create(key, order);

    expect(again).toMatchObject({ status: 201, replayed: false, body: { status: 'PENDING' } });
    expect(again.body?.id).not.toBe(firstId);
    expect(await keyRecords(key)).toEqual([{ operation_scope: 'POST /orders', state: 'COMPLETED' }]);
    expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '5', reserved: '2', available: '3' });
  });
});
