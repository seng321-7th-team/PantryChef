import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { Database, Permission, Role } from '../../src/database/database.types';
import type { Order } from '../../src/orders/order.types';
import { startApi } from '../support/api-app';
import { signTestToken } from '../support/auth-fixtures';
import { orderSchemaViolations, problemSchemaViolations } from '../support/contract-shapes';
import { insertIngredient, insertUser } from '../support/fixtures';
import { insertOrderableMenuItem, orderTableCounts, stockOf } from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

/**
 * PATCH /v1/orders/{orderId}/status end to end on a real PostgreSQL server: real HTTP requests
 * through AppModule (global JwtAuthGuard and RolesGuard, real signed JWTs, `/v1`, validation pipe,
 * Problem Details filter), where OrdersModule serves the status changes and cancellations (S3-17,
 * S3-18) and OrderCreationModule, with its production port bindings, creates the orders.
 */

const PROBLEM_JSON = /^application\/problem\+json/;

describeWithDatabase('PATCH /v1/orders/{orderId}/status on PostgreSQL (HTTP)', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let app: NestExpressApplication;
  let server: App;
  const users: Record<Role, string> = { WAITER: '', CHEF: '', MANAGER: '' };
  /** A waiter who holds ORDER_LATE_CANCEL in the database (role and permissions are read there on every request). */
  let lateCancelWaiter: string;
  let flour: string;
  let pizza: string;
  let keys = 0;

  beforeAll(async () => {
    database = await createTestDatabase('orders_status_http');
    db = database.db;
    app = await startApi(db);
    server = app.getHttpServer();
    users.WAITER = await insertUser(db, 'WAITER');
    users.CHEF = await insertUser(db, 'CHEF');
    users.MANAGER = await insertUser(db, 'MANAGER');
    lateCancelWaiter = await insertUser(db, 'WAITER');
    await db.insertInto('user_permissions').values({ user_id: lateCancelWaiter, permission: 'ORDER_LATE_CANCEL' }).execute();

    flour = await insertIngredient(db, { name: 'Flour', unit: 'g', onHand: 100_000 });
    pizza = await insertOrderableMenuItem(db, {
      name: 'Margherita Pizza',
      price: '240.00',
      updatedBy: users.MANAGER,
      lines: [{ ingredientId: flour, quantity: '200' }],
    });
  });

  // Closing the application also closes the pool (DatabaseModule).
  afterAll(() => app?.close());

  function nextKey(): string {
    keys += 1;
    return `http-status-key-${String(keys).padStart(4, '0')}`;
  }

  async function bearer(role: Role, permissions: Permission[] = [], sub: string = users[role]): Promise<string> {
    return `Bearer ${await signTestToken({ sub, role, permissions })}`;
  }

  async function createOrder(): Promise<Order> {
    const response = await request(server)
      .post('/v1/orders')
      .set('Authorization', await bearer('WAITER'))
      .set('Idempotency-Key', nextKey())
      .send({ tableLabel: 'T7', items: [{ menuItemId: pizza, quantity: 2, note: 'Extra crispy' }] });
    expect(response.status).toBe(201);
    return response.body as Order;
  }

  interface Patch {
    role?: Role;
    permissions?: Permission[];
    key?: string;
    /** The token subject; defaults to the user of `role`. */
    as?: string;
  }

  async function patch(orderId: string, body: object, { role = 'CHEF', permissions = [], key, as }: Patch = {}): Promise<request.Response> {
    let pending = request(server).patch(`/v1/orders/${orderId}/status`).set('Authorization', await bearer(role, permissions, as));
    if (key !== undefined) {
      pending = pending.set('Idempotency-Key', key);
    }
    return pending.send(body);
  }

  async function get(orderId: string): Promise<Order> {
    const response = await request(server).get(`/v1/orders/${orderId}`).set('Authorization', await bearer('MANAGER'));
    expect(response.status).toBe(200);
    return response.body as Order;
  }

  function expectProblem(response: request.Response, status: number, code: string, orderId: string): void {
    expect(response.status).toBe(status);
    expect(response.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(response.body).toMatchObject({ status, code, instance: `/v1/orders/${orderId}/status` });
    expect(problemSchemaViolations(response.body)).toEqual([]);
    expect(response.headers['idempotent-replayed']).toBeUndefined();
  }

  it('PREPARING → 200 with an Order body that matches the contract and equals GET /orders/{orderId}', async () => {
    const order = await createOrder();
    const before = await stockOf(db, flour);

    const response = await patch(order.id, { status: 'PREPARING' });

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.headers['idempotent-replayed']).toBeUndefined();
    expect(response.headers.location).toBeUndefined();
    const body = response.body as Order;
    expect(orderSchemaViolations(body)).toEqual([]);
    expect(body).toMatchObject({
      id: order.id,
      orderNumber: order.orderNumber,
      status: 'PREPARING',
      createdAt: order.createdAt,
      statusHistory: [
        { toStatus: 'PENDING', changedBy: { id: users.WAITER } },
        { fromStatus: 'PENDING', toStatus: 'PREPARING', changedBy: { id: users.CHEF } },
      ],
    });
    expect(body.preparationStartedAt).toBe(body.updatedAt);
    expect(body).not.toHaveProperty('cancellation');
    expect(body).toEqual(await get(order.id));

    const after = await stockOf(db, flour);
    expect(Number(before.on_hand) - Number(after.on_hand)).toBe(400);
    expect(Number(before.reserved) - Number(after.reserved)).toBe(400);
    expect(after.available).toBe(before.available);
  });

  it('READY → 200 with readyAt; a repeat → 409 INVALID_STATUS_TRANSITION as problem+json', async () => {
    const order = await createOrder();
    await patch(order.id, { status: 'PREPARING' });

    const ready = await patch(order.id, { status: 'READY' });
    const again = await patch(order.id, { status: 'READY' });

    expect(ready.status).toBe(200);
    expect(orderSchemaViolations(ready.body)).toEqual([]);
    expect(ready.body).toMatchObject({ status: 'READY', readyAt: (ready.body as Order).updatedAt });
    expect(ready.body).toEqual(await get(order.id));
    expectProblem(again, 409, 'INVALID_STATUS_TRANSITION', order.id);
    expect(again.body).toMatchObject({ detail: `Order ${order.orderNumber} is already READY.` });
  });

  it('with an Idempotency-Key: the repeat is the saved 200 with Idempotent-Replayed: true; without it, 409', async () => {
    const order = await createOrder();
    const key = nextKey();

    const first = await patch(order.id, { status: 'PREPARING' }, { key });
    const stock = await stockOf(db, flour);
    const counts = await orderTableCounts(db);
    const replay = await patch(order.id, { status: 'PREPARING' }, { key });
    const withoutKey = await patch(order.id, { status: 'PREPARING' });
    const otherBody = await patch(order.id, { status: 'READY' }, { key });

    expect(first.status).toBe(200);
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    expect(replay.status).toBe(200);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body).toEqual(first.body);
    expectProblem(withoutKey, 409, 'INVALID_STATUS_TRANSITION', order.id);
    expect(withoutKey.body).toMatchObject({ detail: `Order ${order.orderNumber} is already PREPARING; stock was not deducted again.` });
    expectProblem(otherBody, 422, 'IDEMPOTENCY_KEY_REUSED', order.id);
    expect(await stockOf(db, flour)).toEqual(stock);
    expect(await orderTableCounts(db)).toEqual(counts);
  });

  it('answers 404, then 403, then 409 in the order of the contract', async () => {
    const order = await createOrder();
    const missing = '00000000-0000-4000-8000-000000000404';

    // 404 before 403: an unknown order and a role that may never request PREPARING.
    expectProblem(await patch(missing, { status: 'PREPARING' }, { role: 'WAITER' }), 404, 'RESOURCE_NOT_FOUND', missing);
    // 403 before 409: a chef cancelling is never allowed, whatever the status.
    const forbidden = await patch(order.id, { status: 'CANCELLED' }, { role: 'CHEF' });
    expectProblem(forbidden, 403, 'FORBIDDEN', order.id);
    expectProblem(await patch(order.id, { status: 'READY' }, { role: 'MANAGER' }), 403, 'FORBIDDEN', order.id);
    expectProblem(await patch(order.id, { status: 'READY' }), 409, 'INVALID_STATUS_TRANSITION', order.id);
    expect((await get(order.id)).status).toBe('PENDING');
  });

  describe('cancellation (S3-18)', () => {
    it('a waiter cancels a PENDING order → 200 with Order.cancellation; reserved released, on_hand unchanged', async () => {
      const order = await createOrder();
      const before = await stockOf(db, flour);

      const response = await patch(order.id, { status: 'CANCELLED', reason: 'Customer left' }, { role: 'WAITER' });

      expect(response.status).toBe(200);
      const body = response.body as Order;
      expect(orderSchemaViolations(body)).toEqual([]);
      expect(body).toMatchObject({
        status: 'CANCELLED',
        cancellation: { previousStatus: 'PENDING', late: false, reason: 'Customer left', cancelledBy: { id: users.WAITER }, cancelledAt: body.updatedAt },
      });
      expect(body).toEqual(await get(order.id));
      const after = await stockOf(db, flour);
      expect(after.on_hand).toBe(before.on_hand);
      expect(Number(before.reserved) - Number(after.reserved)).toBe(400);
    });

    it('late: a manager → 200; a waiter with ORDER_LATE_CANCEL in the database → 200; consumed stock is not restored', async () => {
      const first = await createOrder();
      const second = await createOrder();
      for (const order of [first, second]) {
        await patch(order.id, { status: 'PREPARING' });
      }
      await patch(second.id, { status: 'READY' });
      const stock = await stockOf(db, flour);

      const byManager = await patch(first.id, { status: 'CANCELLED', reason: 'Customer left' }, { role: 'MANAGER' });
      const byWaiter = await patch(second.id, { status: 'CANCELLED', reason: 'Dropped the plate' }, { role: 'WAITER', as: lateCancelWaiter });

      expect(byManager.status).toBe(200);
      expect(orderSchemaViolations(byManager.body)).toEqual([]);
      expect(byManager.body).toMatchObject({ cancellation: { previousStatus: 'PREPARING', late: true, reason: 'Customer left' } });
      expect(byWaiter.status).toBe(200);
      expect(byWaiter.body).toMatchObject({ cancellation: { previousStatus: 'READY', late: true, cancelledBy: { id: lateCancelWaiter } } });
      expect(byWaiter.body).toEqual(await get(second.id));
      expect(await stockOf(db, flour)).toEqual(stock);
    });

    it('late: a waiter without the permission → 403 LATE_CANCEL_NOT_PERMITTED; without a reason → 422 CANCELLATION_REASON_REQUIRED', async () => {
      const order = await createOrder();
      await patch(order.id, { status: 'PREPARING' });
      const counts = await orderTableCounts(db);

      const notPermitted = await patch(order.id, { status: 'CANCELLED' }, { role: 'WAITER' });
      const noReason = await patch(order.id, { status: 'CANCELLED' }, { role: 'MANAGER', key: nextKey() });

      expectProblem(notPermitted, 403, 'LATE_CANCEL_NOT_PERMITTED', order.id);
      expect(notPermitted.body).toMatchObject({
        type: '/problems/late-cancel-not-permitted',
        title: 'Late cancellation not permitted',
        detail: 'Only a manager or a waiter with ORDER_LATE_CANCEL may cancel an order in PREPARING or READY.',
      });
      expectProblem(noReason, 422, 'CANCELLATION_REASON_REQUIRED', order.id);
      expect(noReason.body).toMatchObject({
        type: '/problems/cancellation-reason-required',
        title: 'Cancellation reason required',
        detail: 'A reason is required to cancel an order in PREPARING or READY.',
      });
      expect(await orderTableCounts(db)).toEqual(counts);
      expect((await get(order.id)).status).toBe('PREPARING');
    });
  });

  it('answers 401, 400 and 422 before the order is looked at, and changes nothing', async () => {
    const order = await createOrder();
    const counts = await orderTableCounts(db);

    const unauthenticated = await request(server).patch(`/v1/orders/${order.id}/status`).send({ status: 'PREPARING' });
    const badId = await patch('42', { status: 'PREPARING' });
    const badKey = await patch(order.id, { status: 'PREPARING' }, { key: 'short' });
    const badBody = await patch(order.id, { status: 'PENDING' });

    expect(unauthenticated.status).toBe(401);
    expectProblem(badId, 400, 'VALIDATION_FAILED', '42');
    expectProblem(badKey, 400, 'VALIDATION_FAILED', order.id);
    expectProblem(badBody, 422, 'VALIDATION_FAILED', order.id);
    expect(await orderTableCounts(db)).toEqual(counts);
    expect((await get(order.id)).status).toBe('PENDING');
  });
});
