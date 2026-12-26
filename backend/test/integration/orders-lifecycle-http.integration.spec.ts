import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ControlledTransaction, Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Database, Permission, Role } from '../../src/database/database.types';
import type { Order } from '../../src/orders/order.types';
import { startApi } from '../support/api-app';
import { signTestToken } from '../support/auth-fixtures';
import { orderSchemaViolations, problemSchemaViolations } from '../support/contract-shapes';
import { insertIngredient, insertUser } from '../support/fixtures';
import { apiKysely, insertOrderableMenuItem, orderTableCounts, stockOf } from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';
import { waitUntilLockWaiters } from '../support/wait-for-lock';

/**
 * The errors of the order lifecycle paths of orders-lifecycle-regression.integration.spec.ts over
 * HTTP (S4-17, #286): RFC 9457 Problem Details (`application/problem+json`) with `status`, `title`
 * and `code`, and `Idempotent-Replayed: true` on a replay. Only paths that
 * orders-create-http.integration.spec.ts and orders-status-http.integration.spec.ts do not cover.
 *
 * Every caller is an active `users` row, and the waiter who may cancel late has
 * `ORDER_LATE_CANCEL` both in the token and in `user_permissions`, so the tests hold whether the
 * guards read the account from the token or from the database. The application runs over a pool
 * of its own whose `application_name` the lock barrier counts; no test sleeps for a fixed time.
 */

const LABEL = 'orders_lifecycle_http';
const APP_NAME = `pc_orders_lifecycle_http_${process.pid}`;
const PROBLEM_JSON = /^application\/problem\+json/;

type Caller = Role | 'LATE_WAITER';

describeWithDatabase('Order lifecycle errors over HTTP on PostgreSQL (S4-17)', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let app: NestExpressApplication;
  let server: App;
  const users: Record<Caller, string> = { WAITER: '', LATE_WAITER: '', CHEF: '', MANAGER: '' };
  let keys = 0;
  const open: ControlledTransaction<Database>[] = [];

  beforeAll(async () => {
    database = await createTestDatabase(LABEL);
    db = database.db;
    app = await startApi(apiKysely(LABEL, { maxConnections: 8, applicationName: APP_NAME }));
    server = app.getHttpServer();
    users.WAITER = await insertUser(db, 'WAITER');
    users.LATE_WAITER = await insertUser(db, 'WAITER');
    users.CHEF = await insertUser(db, 'CHEF');
    users.MANAGER = await insertUser(db, 'MANAGER');
    await db.insertInto('user_permissions').values({ user_id: users.LATE_WAITER, permission: 'ORDER_LATE_CANCEL' }).execute();
  });

  afterEach(async () => {
    for (const trx of open.splice(0)) {
      if (!trx.isCommitted && !trx.isRolledBack) {
        await trx.rollback().execute();
      }
    }
  });

  // Closing the application also closes its pool (DatabaseModule).
  afterAll(async () => {
    await app?.close();
    await database?.destroy();
  });

  function nextKey(): string {
    keys += 1;
    return `http-lifecycle-key-${String(keys).padStart(4, '0')}`;
  }

  async function bearer(caller: Caller): Promise<string> {
    const role: Role = caller === 'LATE_WAITER' ? 'WAITER' : caller;
    const permissions: Permission[] = caller === 'LATE_WAITER' ? ['ORDER_LATE_CANCEL'] : [];
    return `Bearer ${await signTestToken({ sub: users[caller], role, permissions })}`;
  }

  async function post(body: object, key: string): Promise<request.Response> {
    return request(server).post('/v1/orders').set('Authorization', await bearer('WAITER')).set('Idempotency-Key', key).send(body);
  }

  async function patch(orderId: string, body: object, caller: Caller, key?: string): Promise<request.Response> {
    let pending = request(server).patch(`/v1/orders/${orderId}/status`).set('Authorization', await bearer(caller));
    if (key !== undefined) {
      pending = pending.set('Idempotency-Key', key);
    }
    return pending.send(body);
  }

  /** An ingredient with `onHand` pieces and a menu item that needs one per portion. */
  async function dish(onHand: number): Promise<{ ingredientId: string; menuItemId: string }> {
    const ingredientId = await insertIngredient(db, { unit: 'piece', onHand });
    const menuItemId = await insertOrderableMenuItem(db, { updatedBy: users.MANAGER, lines: [{ ingredientId, quantity: '1' }] });
    return { ingredientId, menuItemId };
  }

  async function createOrder(menuItemId: string, quantity = 1): Promise<Order> {
    const response = await post({ items: [{ menuItemId, quantity }] }, nextKey());
    expect(response.status).toBe(201);
    return response.body as Order;
  }

  function expectProblem(response: request.Response, status: number, title: string, code: string, instance: string): void {
    expect(response.status).toBe(status);
    expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(response.body).toMatchObject({ status, title, code, instance });
    expect(problemSchemaViolations(response.body)).toEqual([]);
    expect(response.headers['idempotent-replayed']).toBeUndefined();
  }

  it('1. 409 INSUFFICIENT_STOCK with shortages[] while another order holds the last stock; after its cancellation the same key and body answer 201', async () => {
    const { ingredientId, menuItemId } = await dish(1);
    const holder = await createOrder(menuItemId);
    const body = { items: [{ menuItemId, quantity: 1 }] };
    const key = nextKey();

    const refused = await post(body, key);

    expectProblem(refused, 409, 'Insufficient stock', 'INSUFFICIENT_STOCK', '/v1/orders');
    expect(refused.body).toMatchObject({
      type: '/problems/insufficient-stock',
      shortages: [{ ingredientId, unit: 'piece', required: 1, available: 0 }],
    });
    expect(refused.headers.location).toBeUndefined();

    const cancelled = await patch(holder.id, { status: 'CANCELLED' }, 'WAITER');
    expect(cancelled.status).toBe(200);
    const created = await post(body, key);

    expect(created.status).toBe(201);
    expect(created.headers['idempotent-replayed']).toBeUndefined();
    expect(orderSchemaViolations(created.body)).toEqual([]);
    expect(created.headers.location).toBe(`/v1/orders/${(created.body as Order).id}`);
    expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '1', reserved: '1', available: '0' });
  });

  it('2. two cancellations of a PENDING order at the same time: one 200, the other 409 INVALID_STATUS_TRANSITION as problem+json', async () => {
    const { ingredientId, menuItemId } = await dish(5);
    const order = await createOrder(menuItemId, 2);

    // Both requests queue for the order row that the test holds (K13), the waiter's first.
    const holder = await db.startTransaction().execute();
    open.push(holder);
    await holder.selectFrom('orders').select('status').where('id', '=', order.id).forUpdate().execute();
    const first = patch(order.id, { status: 'CANCELLED' }, 'WAITER');
    await waitUntilLockWaiters(db, APP_NAME, 1, { pending: [first] });
    const second = patch(order.id, { status: 'CANCELLED', reason: 'Customer left' }, 'MANAGER');
    await waitUntilLockWaiters(db, APP_NAME, 2, { pending: [first, second] });
    await holder.commit().execute();
    const [winner, loser] = await Promise.all([first, second]);

    expect(winner.status).toBe(200);
    expect(winner.body).toMatchObject({ status: 'CANCELLED', cancellation: { previousStatus: 'PENDING', cancelledBy: { id: users.WAITER } } });
    expectProblem(loser, 409, 'Invalid status transition', 'INVALID_STATUS_TRANSITION', `/v1/orders/${order.id}/status`);
    expect(loser.body).toMatchObject({ detail: `Order ${order.orderNumber} is already CANCELLED.` });
    expect(await stockOf(db, ingredientId)).toEqual({ on_hand: '5', reserved: '0', available: '5' });
  });

  it('3. a late cancellation with a key: the repeat is the saved 200 with Idempotent-Replayed: true; another reason is 422 IDEMPOTENCY_KEY_REUSED', async () => {
    const { ingredientId, menuItemId } = await dish(5);
    const order = await createOrder(menuItemId, 2);
    expect((await patch(order.id, { status: 'PREPARING' }, 'CHEF')).status).toBe(200);
    const key = nextKey();

    const first = await patch(order.id, { status: 'CANCELLED', reason: 'Customer left' }, 'LATE_WAITER', key);
    const stock = await stockOf(db, ingredientId);
    const counts = await orderTableCounts(db);
    const replay = await patch(order.id, { status: 'CANCELLED', reason: 'Customer left' }, 'LATE_WAITER', key);
    const otherReason = await patch(order.id, { status: 'CANCELLED', reason: 'Kitchen closed' }, 'LATE_WAITER', key);

    expect(first.status).toBe(200);
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    expect(first.body).toMatchObject({ status: 'CANCELLED', cancellation: { previousStatus: 'PREPARING', late: true, cancelledBy: { id: users.LATE_WAITER } } });
    expect(replay.status).toBe(200);
    expect(replay.headers['content-type']).toMatch(/^application\/json/);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body).toEqual(first.body);
    expectProblem(otherReason, 422, 'Idempotency key reused', 'IDEMPOTENCY_KEY_REUSED', `/v1/orders/${order.id}/status`);
    expect(await stockOf(db, ingredientId)).toEqual(stock);
    expect(stock).toEqual({ on_hand: '3', reserved: '0', available: '3' });
    expect(await orderTableCounts(db)).toEqual(counts);
  });
});
