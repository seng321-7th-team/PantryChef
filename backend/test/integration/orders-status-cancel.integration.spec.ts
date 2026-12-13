import type { TestingModule } from '@nestjs/testing';
import { sql, type ControlledTransaction, type Kysely } from 'kysely';
import type { AuthenticatedUser } from '../../src/auth/authenticated-user';
import { ProblemException, type ProblemDetails } from '../../src/common/problem/problem-details';
import type { Database, Permission, Role } from '../../src/database/database.types';
import type { OrderStatusUpdateDto } from '../../src/orders/dto/order-status-update.dto';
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
 * Cancellations (`OrderStatusService.updateStatus` with `CANCELLED`, S3-18, #147) on a real
 * PostgreSQL server: a `PENDING` cancellation releases the reservations, a late one (from `PREPARING`
 * or `READY`) changes no stock; both write their audit entry in the same transaction. Orders are
 * created through `OrdersService.createOrder` (S3-16) and prepared through the same service (S3-17).
 *
 * Same set-up as orders-status.integration.spec.ts: the services share a pool of their own whose
 * `application_name` the lock barriers count; no test sleeps for a fixed time.
 */

const LABEL = 'orders_status_cancel';
const APP_NAME = `pc_orders_cancel_${process.pid}`;

interface Outcome {
  status: number;
  replayed?: boolean;
  body?: Order;
  problem?: ProblemDetails;
}

describeWithDatabase('Order cancellation on PostgreSQL (S3-18, OrderStatusService)', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let moduleRef: TestingModule;
  let orders: OrdersService;
  let status: OrderStatusService;
  const users = { waiter: '', lateWaiter: '', chef: '', manager: '' };
  let keys = 0;
  const open: ControlledTransaction<Database>[] = [];

  beforeAll(async () => {
    database = await createTestDatabase(LABEL);
    db = database.db;
    moduleRef = await compileOrderCreation(apiKysely(LABEL, { maxConnections: 8, applicationName: APP_NAME }), [OrdersModule]);
    orders = moduleRef.get(OrdersService);
    status = moduleRef.get(OrderStatusService);
    users.waiter = await insertUser(db, 'WAITER');
    users.lateWaiter = await insertUser(db, 'WAITER');
    users.chef = await insertUser(db, 'CHEF');
    users.manager = await insertUser(db, 'MANAGER');
  });

  afterEach(async () => {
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

  function nextKey(prefix = 'cancel-key'): string {
    keys += 1;
    return `${prefix}-${String(keys).padStart(4, '0')}`;
  }

  /** A waiter without `ORDER_LATE_CANCEL`. */
  function waiter(): AuthenticatedUser {
    return { id: users.waiter, role: 'WAITER', permissions: [] };
  }
  /** The permission comes from the token (ADR-006); the database row is not read. */
  function lateWaiter(): AuthenticatedUser {
    const permissions: Permission[] = ['ORDER_LATE_CANCEL'];
    return { id: users.lateWaiter, role: 'WAITER', permissions };
  }
  function as(role: Role): AuthenticatedUser {
    return { id: role === 'CHEF' ? users.chef : role === 'MANAGER' ? users.manager : users.waiter, role, permissions: [] };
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

  /** An ingredient and a PENDING order that reserves `portions` × `quantity` of it. */
  async function pendingOrder(onHand: number | string, portions = 1, quantity = '1'): Promise<{ ingredientId: string; order: Order; menuItemId: string }> {
    const ingredientId = await insertIngredient(db, { onHand, unit: 'piece' });
    const menuItemId = await insertOrderableMenuItem(db, { updatedBy: users.manager, lines: [{ ingredientId, quantity }] });
    const result = await orders.createOrder({ userId: users.waiter, idempotencyKey: nextKey('order-key'), order: { items: [{ menuItemId, quantity: portions }] } });
    return { ingredientId, order: result.body as Order, menuItemId };
  }

  async function holdOrder(orderId: string): Promise<ControlledTransaction<Database>> {
    const trx = await db.startTransaction().execute();
    open.push(trx);
    await trx.selectFrom('orders').select('status').where('id', '=', orderId).forUpdate().execute();
    return trx;
  }

  async function stockNumbers(ingredientId: string): Promise<[number, number, number]> {
    const stock = await stockOf(db, ingredientId);
    return [Number(stock.on_hand), Number(stock.reserved), Number(stock.available)];
  }

  async function counts(): Promise<OrderTableCounts & { audit_logs: number }> {
    const { total } = await db
      .selectFrom('audit_logs')
      .select((eb) => eb.fn.countAll<string>().as('total'))
      .executeTakeFirstOrThrow();
    return { ...(await orderTableCounts(db)), audit_logs: Number(total) };
  }

  function delta(before: Record<string, number>, after: Record<string, number>): Record<string, number> {
    return Object.fromEntries(Object.entries(after).map(([table, count]) => [table, count - before[table]]));
  }

  function orderRow(orderId: string) {
    return db.selectFrom('orders').selectAll().where('id', '=', orderId).executeTakeFirstOrThrow();
  }

  function auditOf(orderId: string) {
    return db.selectFrom('audit_logs').selectAll().where('entity_id', '=', orderId).orderBy('occurred_at').execute();
  }

  function reservationsOf(orderId: string) {
    return db.selectFrom('reservations').select(['status', 'resolved_at']).where('order_id', '=', orderId).execute();
  }

  function movementsOf(orderId: string, type: 'RELEASE' | 'CONSUME') {
    return db
      .selectFrom('stock_movements as m')
      .innerJoin('reservations as r', 'r.id', 'm.reservation_id')
      .innerJoin('order_items as oi', 'oi.id', 'r.order_item_id')
      .select(['m.ingredient_id', 'm.quantity', 'm.on_hand_after', 'm.reserved_after', 'm.performed_by', 'm.created_at', 'oi.line_no'])
      .where('m.order_id', '=', orderId)
      .where('m.type', '=', type)
      .orderBy('m.ingredient_id')
      .orderBy('oi.line_no')
      .execute();
  }

  describe('6. PENDING cancellation', () => {
    it('releases the reservations: reserved falls, on_hand stays, RELEASE movements in item order, ORDER_CANCELLED audit', async () => {
      const cheese = await insertIngredient(db, { name: 'Cancel Cheese', unit: 'g', onHand: '50.5' });
      const basil = await insertIngredient(db, { name: 'Cancel Basil', unit: 'piece', onHand: 10 });
      const pizza = await insertOrderableMenuItem(db, { updatedBy: users.manager, lines: [{ ingredientId: cheese, quantity: '12.25' }] });
      const caprese = await insertOrderableMenuItem(db, {
        updatedBy: users.manager,
        lines: [
          { ingredientId: cheese, quantity: '0.1' },
          { ingredientId: basil, quantity: '2' },
        ],
      });
      const other = await orders.createOrder({ userId: users.waiter, idempotencyKey: nextKey('order-key'), order: { items: [{ menuItemId: caprese, quantity: 1 }] } });
      const created = await orders.createOrder({
        userId: users.waiter,
        idempotencyKey: nextKey('order-key'),
        order: { items: [{ menuItemId: pizza, quantity: 2 }, { menuItemId: caprese, quantity: 3 }] },
      });
      const order = created.body as Order;
      expect(await stockNumbers(cheese)).toEqual([50.5, 24.9, 25.6]);
      expect(await stockNumbers(basil)).toEqual([10, 8, 2]);
      const before = await counts();

      const outcome = await change(order.id, { status: 'CANCELLED', reason: 'Customer left' }, waiter());

      expect(outcome).toMatchObject({ status: 200, body: { id: order.id, status: 'CANCELLED' } });
      expect(await stockNumbers(cheese)).toEqual([50.5, 0.1, 50.4]);
      expect(await stockNumbers(basil)).toEqual([10, 2, 8]);
      expect(delta(before, await counts())).toEqual({
        orders: 0,
        order_items: 0,
        order_status_history: 1,
        reservations: 0,
        stock_movements: 3,
        idempotency_records: 0,
        audit_logs: 1,
      });

      const released = await movementsOf(order.id, 'RELEASE');
      const byIngredient = (ingredientId: string) =>
        released
          .filter((m) => m.ingredient_id === ingredientId)
          .map((m) => [m.line_no, Number(m.quantity), Number(m.on_hand_after), Number(m.reserved_after)]);
      expect(byIngredient(cheese)).toEqual([
        [1, -24.5, 50.5, 0.4],
        [2, -0.3, 50.5, 0.1],
      ]);
      expect(byIngredient(basil)).toEqual([[2, -6, 10, 2]]);
      expect(new Set(released.map((m) => m.performed_by))).toEqual(new Set([users.waiter]));

      const row = await orderRow(order.id);
      expect(row).toMatchObject({
        status: 'CANCELLED',
        cancelled_by: users.waiter,
        cancel_reason: 'Customer left',
        previous_status: 'PENDING',
        late_cancellation: false,
        preparation_started_at: null,
      });
      expect(row.cancelled_at).toEqual(row.updated_at);
      expect((await reservationsOf(order.id)).map((r) => r.status)).toEqual(['RELEASED', 'RELEASED', 'RELEASED']);
      for (const reservation of await reservationsOf(order.id)) {
        expect(reservation.resolved_at).toEqual(row.cancelled_at);
      }
      expect((await reservationsOf((other.body as Order).id)).map((r) => r.status)).toEqual(['ACTIVE', 'ACTIVE']);

      const [entry] = await auditOf(order.id);
      expect(entry).toMatchObject({
        action: 'ORDER_CANCELLED',
        actor_id: users.waiter,
        entity_type: 'ORDER',
        entity_id: order.id,
        previous_status: 'PENDING',
        reason: 'Customer left',
        details: {},
      });
      expect(entry.occurred_at.getTime()).toBeLessThanOrEqual(row.cancelled_at?.getTime() ?? Number.NaN);

      expect(outcome.body?.cancellation).toEqual({
        previousStatus: 'PENDING',
        late: false,
        reason: 'Customer left',
        cancelledBy: expect.objectContaining({ id: users.waiter }),
        cancelledAt: row.cancelled_at?.toISOString(),
      });
      expect(outcome.body?.statusHistory.at(-1)).toMatchObject({ fromStatus: 'PENDING', toStatus: 'CANCELLED', reason: 'Customer left' });
      expect(outcome.body).toEqual(await moduleRef.get(OrderQueriesService, { strict: false }).getOrder(order.id));
    });

    it('a manager may cancel without a reason; the audit entry and the order then have none', async () => {
      const { ingredientId, order } = await pendingOrder(5, 2);

      const outcome = await change(order.id, { status: 'CANCELLED' }, as('MANAGER'));

      expect(outcome.status).toBe(200);
      expect(outcome.body?.cancellation).not.toHaveProperty('reason');
      expect(await stockNumbers(ingredientId)).toEqual([5, 0, 5]);
      const [entry] = await auditOf(order.id);
      expect(entry).toMatchObject({ action: 'ORDER_CANCELLED', actor_id: users.manager, previous_status: 'PENDING', reason: null });
      expect((await orderRow(order.id)).cancel_reason).toBeNull();
    });

    it('a cancelled order is terminal: cancelling again or preparing it is 409, and with a key the repeat is a replay', async () => {
      const { ingredientId, order } = await pendingOrder(5, 2);
      const key = nextKey();

      const first = await change(order.id, { status: 'CANCELLED' }, waiter(), key);
      const before = await counts();
      const replay = await change(order.id, { status: 'CANCELLED' }, waiter(), key);
      const again = await change(order.id, { status: 'CANCELLED', reason: 'Twice' }, as('MANAGER'));
      const prepare = await change(order.id, { status: 'PREPARING' }, as('CHEF'));

      expect(first.status).toBe(200);
      expect(replay).toEqual({ status: 200, replayed: true, body: first.body });
      expect(again.problem).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION', detail: `Order ${order.orderNumber} is already CANCELLED.` });
      expect(prepare.problem).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });
      expect(delta(before, await counts())).toEqual({
        orders: 0,
        order_items: 0,
        order_status_history: 0,
        reservations: 0,
        stock_movements: 0,
        idempotency_records: 0,
        audit_logs: 0,
      });
      expect(await stockNumbers(ingredientId)).toEqual([5, 0, 5]);
    });
  });

  describe('7. late cancellation', () => {
    it.each<['MANAGER' | 'WAITER with ORDER_LATE_CANCEL', 'PREPARING' | 'READY']>([
      ['MANAGER', 'PREPARING'],
      ['MANAGER', 'READY'],
      ['WAITER with ORDER_LATE_CANCEL', 'PREPARING'],
      ['WAITER with ORDER_LATE_CANCEL', 'READY'],
    ])('%s cancelling a %s order: 200, consumed stock not restored, ORDER_LATE_CANCELLED audit', async (who, from) => {
      const { ingredientId, order } = await pendingOrder(5, 2);
      await change(order.id, { status: 'PREPARING' }, as('CHEF'));
      if (from === 'READY') {
        await change(order.id, { status: 'READY' }, as('CHEF'));
      }
      const user = who === 'MANAGER' ? as('MANAGER') : lateWaiter();
      const before = await counts();

      const outcome = await change(order.id, { status: 'CANCELLED', reason: 'Customer left' }, user);

      expect(outcome).toMatchObject({ status: 200, body: { status: 'CANCELLED' } });
      expect(await stockNumbers(ingredientId)).toEqual([3, 0, 3]);
      expect((await reservationsOf(order.id)).map((r) => r.status)).toEqual(['CONSUMED']);
      expect(await movementsOf(order.id, 'RELEASE')).toEqual([]);
      expect(delta(before, await counts())).toEqual({
        orders: 0,
        order_items: 0,
        order_status_history: 1,
        reservations: 0,
        stock_movements: 0,
        idempotency_records: 0,
        audit_logs: 1,
      });
      const row = await orderRow(order.id);
      expect(row).toMatchObject({
        status: 'CANCELLED',
        cancelled_by: user.id,
        cancel_reason: 'Customer left',
        previous_status: from,
        late_cancellation: true,
      });
      expect(row.preparation_started_at).not.toBeNull();
      const [entry] = await auditOf(order.id);
      expect(entry).toMatchObject({
        action: 'ORDER_LATE_CANCELLED',
        actor_id: user.id,
        entity_type: 'ORDER',
        entity_id: order.id,
        previous_status: from,
        reason: 'Customer left',
      });
      expect(entry.occurred_at.getTime()).toBeLessThanOrEqual(row.cancelled_at?.getTime() ?? Number.NaN);
      expect(outcome.body?.cancellation).toMatchObject({ previousStatus: from, late: true, reason: 'Customer left', cancelledBy: { id: user.id } });
    });

    it('a waiter without ORDER_LATE_CANCEL gets 403 LATE_CANCEL_NOT_PERMITTED, with or without a reason; nothing changes', async () => {
      const { ingredientId, order } = await pendingOrder(5, 2);
      await change(order.id, { status: 'PREPARING' }, as('CHEF'));
      const before = await counts();
      const stock = await stockNumbers(ingredientId);
      const row = await orderRow(order.id);

      const withReason = await change(order.id, { status: 'CANCELLED', reason: 'Customer left' }, waiter(), nextKey());
      const withoutReason = await change(order.id, { status: 'CANCELLED' }, waiter());

      for (const outcome of [withReason, withoutReason]) {
        expect(outcome.problem).toMatchObject({ status: 403, code: 'LATE_CANCEL_NOT_PERMITTED' });
      }
      expect(delta(before, await counts())).toMatchObject({ order_status_history: 0, audit_logs: 0, idempotency_records: 0 });
      expect(await stockNumbers(ingredientId)).toEqual(stock);
      expect(await orderRow(order.id)).toEqual(row);
    });

    it('a manager or an allowed waiter without a reason gets 422 CANCELLATION_REASON_REQUIRED; nothing changes', async () => {
      const { order } = await pendingOrder(5, 1);
      await change(order.id, { status: 'PREPARING' }, as('CHEF'));
      await change(order.id, { status: 'READY' }, as('CHEF'));
      const before = await counts();
      const row = await orderRow(order.id);

      const manager = await change(order.id, { status: 'CANCELLED' }, as('MANAGER'), nextKey());
      const allowed = await change(order.id, { status: 'CANCELLED' }, lateWaiter());

      for (const outcome of [manager, allowed]) {
        expect(outcome.problem).toMatchObject({ status: 422, code: 'CANCELLATION_REASON_REQUIRED' });
      }
      expect(delta(before, await counts())).toMatchObject({ order_status_history: 0, audit_logs: 0, idempotency_records: 0 });
      expect(await orderRow(order.id)).toEqual(row);
    });
  });

  describe('8. PREPARING and a PENDING cancellation at the same time: exactly one wins, stock stays consistent', () => {
    it.each(['PREPARING', 'CANCELLED'])('%s first in the lock queue', async (firstTarget) => {
      const { ingredientId, order } = await pendingOrder(5, 2);
      const prepare = () => change(order.id, { status: 'PREPARING' }, as('CHEF'));
      const cancel = () => change(order.id, { status: 'CANCELLED' }, waiter());

      const holder = await holdOrder(order.id);
      const first = firstTarget === 'PREPARING' ? prepare() : cancel();
      await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [first] });
      const second = firstTarget === 'PREPARING' ? cancel() : prepare();
      await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [first, second] });
      await holder.commit().execute();
      const [a, b] = await Promise.all([first, second]);

      const final = await orderRow(order.id);
      expect([a.status, b.status].filter((code) => code === 200)).toHaveLength(1);
      if (final.status === 'PREPARING') {
        // The chef won: the waiter's cancellation became a late one, which needs the permission.
        const loser = a.status === 200 ? b : a;
        expect(loser.problem).toMatchObject({ status: 403, code: 'LATE_CANCEL_NOT_PERMITTED' });
        expect(await stockNumbers(ingredientId)).toEqual([3, 0, 3]);
        expect((await reservationsOf(order.id)).map((r) => r.status)).toEqual(['CONSUMED']);
        expect(await auditOf(order.id)).toEqual([]);
      } else {
        expect(final.status).toBe('CANCELLED');
        const loser = a.status === 200 ? b : a;
        expect(loser.problem).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION' });
        expect(await stockNumbers(ingredientId)).toEqual([5, 0, 5]);
        expect((await reservationsOf(order.id)).map((r) => r.status)).toEqual(['RELEASED']);
        expect((await auditOf(order.id)).map((entry) => entry.action)).toEqual(['ORDER_CANCELLED']);
      }
      const resolutions = (await movementsOf(order.id, 'CONSUME')).length + (await movementsOf(order.id, 'RELEASE')).length;
      expect(resolutions).toBe(1);
    });
  });

  it('9. a failed cancellation writes nothing: no history, movement, audit entry or key', async () => {
    const { ingredientId, order } = await pendingOrder(5, 1);
    const prepared = await pendingOrder(5, 1);
    await change(prepared.order.id, { status: 'PREPARING' }, as('CHEF'));
    const missing = '00000000-0000-4000-8000-000000000404';
    const before = await counts();
    const rows = [await orderRow(order.id), await orderRow(prepared.order.id)];
    const stock = [await stockNumbers(ingredientId), await stockNumbers(prepared.ingredientId)];

    const failures = [
      await change(missing, { status: 'CANCELLED', reason: 'Nobody' }, as('MANAGER'), nextKey()),
      await change(order.id, { status: 'CANCELLED' }, as('CHEF'), nextKey()),
      await change(prepared.order.id, { status: 'CANCELLED', reason: 'Too late' }, waiter(), nextKey()),
      await change(prepared.order.id, { status: 'CANCELLED' }, as('MANAGER'), nextKey()),
    ];

    expect(failures.map((failure) => [failure.status, failure.problem?.code])).toEqual([
      [404, 'RESOURCE_NOT_FOUND'],
      [403, 'FORBIDDEN'],
      [403, 'LATE_CANCEL_NOT_PERMITTED'],
      [422, 'CANCELLATION_REASON_REQUIRED'],
    ]);
    expect(delta(before, await counts())).toEqual({
      orders: 0,
      order_items: 0,
      order_status_history: 0,
      reservations: 0,
      stock_movements: 0,
      idempotency_records: 0,
      audit_logs: 0,
    });
    expect([await orderRow(order.id), await orderRow(prepared.order.id)]).toEqual(rows);
    expect([await stockNumbers(ingredientId), await stockNumbers(prepared.ingredientId)]).toEqual(stock);
  });

  describe('TC-15: rollback after status writes', () => {
    const cases = [
      { target: 'PREPARING', role: 'CHEF', stockAfter: [8, 0, 8] },
      { target: 'CANCELLED', role: 'WAITER', stockAfter: [10, 0, 10] },
    ] as const;

    it.each(cases)('rolls back $target when idempotency completion fails', async ({ target, role, stockAfter }) => {
      const { ingredientId, order } = await pendingOrder(10, 2);
      const key = nextKey('tc15');
      const readState = async () => ({
        order: await orderRow(order.id),
        stock: await stockOf(db, ingredientId),
        history: await db.selectFrom('order_status_history').selectAll().where('order_id', '=', order.id).orderBy('id').execute(),
        reservations: await db.selectFrom('reservations').selectAll().where('order_id', '=', order.id).orderBy('id').execute(),
        movements: await db.selectFrom('stock_movements').selectAll().where('order_id', '=', order.id).orderBy('id').execute(),
        audit: await auditOf(order.id),
        idempotency: await db.selectFrom('idempotency_records').selectAll().where('idempotency_key', '=', key).execute(),
      });
      const before = await readState();
      expect(before.order.status).toBe('PENDING');
      expect(before.reservations.map((row) => row.status)).toEqual(['ACTIVE']);
      expect(before.idempotency).toEqual([]);

      // Completion is the final write, after stock, order, history and any cancellation audit.
      // These objects live in this suite's disposable schema and fire only for this request key.
      await sql`
        CREATE FUNCTION tc15_fail_completion() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'TC-15 injected failure at idempotency completion';
        END;
        $$
      `.execute(db);
      try {
        await sql`
          CREATE TRIGGER tc15_fail_completion BEFORE UPDATE ON idempotency_records
          FOR EACH ROW WHEN (NEW.idempotency_key = ${sql.lit(key)})
          EXECUTE FUNCTION tc15_fail_completion()
        `.execute(db);

        await expect(change(order.id, { status: target }, as(role), key)).rejects.toMatchObject({
          code: 'P0001',
          message: 'TC-15 injected failure at idempotency completion',
        });
        expect(await readState()).toEqual(before);
      } finally {
        await sql`DROP TRIGGER IF EXISTS tc15_fail_completion ON idempotency_records`.execute(db);
        await sql`DROP FUNCTION tc15_fail_completion()`.execute(db);
      }

      expect(await change(order.id, { status: target }, as(role), key)).toMatchObject({
        status: 200,
        replayed: false,
        body: { id: order.id, status: target },
      });
      expect(await stockNumbers(ingredientId)).toEqual(stockAfter);
      const after = await readState();
      expect(after.history).toHaveLength(before.history.length + 1);
      expect(after.movements).toHaveLength(before.movements.length + 1);
      expect(after.reservations.map((row) => row.status)).toEqual([target === 'PREPARING' ? 'CONSUMED' : 'RELEASED']);
      expect(after.audit).toHaveLength(before.audit.length + (target === 'CANCELLED' ? 1 : 0));
      expect(after.idempotency).toHaveLength(1);
    });
  });
});
