import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import { hashPassword } from '../../src/auth/password-hash';
import type { Database, Role } from '../../src/database/database.types';
import type { Order } from '../../src/orders/order.types';
import { startApi } from '../support/api-app';
import { FAST_SCRYPT, signTestToken } from '../support/auth-fixtures';
import { insertIngredient, insertUser } from '../support/fixtures';
import { insertOrderableMenuItem } from '../support/order-fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

/**
 * The per-request account check (ADR-013, contract 0.5.0 `bearerAuth`; S4-16, #283) on a real
 * PostgreSQL server: a token from `POST /auth/login` stops working on the next request after the
 * account is deactivated, and a permission removed after sign-in no longer applies, without
 * signing in again. Role and permissions come from the database, not from the token.
 *
 * The accounts are changed directly in the database here; `PUT /users/{userId}` does the same
 * through the API in users-http.integration.spec.ts.
 */

const PASSWORD = 'S3cure-Passw0rd';
const UNAUTHENTICATED = {
  status: 401,
  code: 'UNAUTHENTICATED',
  detail: 'The access token is missing, invalid or expired.',
};

describeWithDatabase('Per-request account check on PostgreSQL (HTTP)', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let db: Kysely<Database>;
  let app: NestExpressApplication;
  let server: App;
  let chef: string;
  let manager: string;
  let pizza: string;
  let keys = 0;

  async function insertAccount(username: string, role: Role, lateCancel = false): Promise<string> {
    const { id } = await db
      .insertInto('users')
      .values({ username, full_name: `Account ${username}`, password_hash: await hashPassword(PASSWORD, FAST_SCRYPT), role })
      .returning('id')
      .executeTakeFirstOrThrow();
    if (lateCancel) {
      await db.insertInto('user_permissions').values({ user_id: id, permission: 'ORDER_LATE_CANCEL' }).execute();
    }
    return id;
  }

  async function signIn(username: string): Promise<string> {
    const response = await request(server).post('/v1/auth/login').send({ username, password: PASSWORD });
    expect(response.status).toBe(200);
    return `Bearer ${(response.body as { accessToken: string }).accessToken}`;
  }

  function setActive(id: string, active: boolean) {
    return db.updateTable('users').set({ active }).where('id', '=', id).execute();
  }

  async function createPreparingOrder(waiterAuthorization: string): Promise<string> {
    keys += 1;
    const created = await request(server)
      .post('/v1/orders')
      .set('Authorization', waiterAuthorization)
      .set('Idempotency-Key', `account-check-${String(keys).padStart(4, '0')}`)
      .send({ items: [{ menuItemId: pizza, quantity: 1 }] });
    expect(created.status).toBe(201);
    const { id } = created.body as Order;
    const started = await request(server)
      .patch(`/v1/orders/${id}/status`)
      .set('Authorization', `Bearer ${await signTestToken({ sub: chef, role: 'CHEF', permissions: [] })}`)
      .send({ status: 'PREPARING' });
    expect(started.status).toBe(200);
    return id;
  }

  function lateCancel(orderId: string, authorization: string) {
    return request(server)
      .patch(`/v1/orders/${orderId}/status`)
      .set('Authorization', authorization)
      .send({ status: 'CANCELLED', reason: 'Customer left' });
  }

  beforeAll(async () => {
    database = await createTestDatabase('account_check');
    db = database.db;
    app = await startApi(db);
    server = app.getHttpServer();
    chef = await insertUser(db, 'CHEF');
    manager = await insertUser(db, 'MANAGER');
    const flour = await insertIngredient(db, { name: 'Flour', unit: 'g', onHand: 100_000 });
    pizza = await insertOrderableMenuItem(db, {
      name: 'Margherita Pizza',
      price: '240.00',
      updatedBy: manager,
      lines: [{ ingredientId: flour, quantity: '200' }],
    });
  });

  // Closing the application also closes the pool (DatabaseModule).
  afterAll(() => app?.close());

  it('a token issued before the account was deactivated gets 401 on the next request, on every protected route', async () => {
    const id = await insertAccount('check.deactivated', 'WAITER');
    const authorization = await signIn('check.deactivated');
    await request(server).get('/v1/ingredients').set('Authorization', authorization).expect(200);

    await setActive(id, false);

    for (const path of ['/v1/ingredients', '/v1/orders', '/v1/auth/me']) {
      const response = await request(server).get(path).set('Authorization', authorization);
      expect(response.status).toBe(401);
      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.headers['www-authenticate']).toBe('Bearer error="invalid_token"');
      expect(response.body).toMatchObject({ ...UNAUTHENTICATED, instance: path });
    }
  });

  it('the same token works again once the account is reactivated (the check runs on every request)', async () => {
    const id = await insertAccount('check.reactivated', 'WAITER');
    const authorization = await signIn('check.reactivated');
    await setActive(id, false);
    await request(server).get('/v1/ingredients').set('Authorization', authorization).expect(401);

    await setActive(id, true);

    await request(server).get('/v1/ingredients').set('Authorization', authorization).expect(200);
  });

  it('public routes are not affected: /health and /auth/login answer as before', async () => {
    const id = await insertAccount('check.public', 'WAITER');
    const authorization = await signIn('check.public');
    await setActive(id, false);

    await request(server).get('/v1/health').set('Authorization', authorization).expect(200);
    const login = await request(server).post('/v1/auth/login').send({ username: 'check.public', password: PASSWORD });
    expect(login.status).toBe(401);
    expect(login.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('a token of an account that does not exist gets 401', async () => {
    const token = await signTestToken({ sub: '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b', role: 'MANAGER', permissions: [] });

    const response = await request(server).get('/v1/ingredients').set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject(UNAUTHENTICATED);
  });

  it('when ORDER_LATE_CANCEL is removed from a waiter, the same token gets 403 LATE_CANCEL_NOT_PERMITTED on a late cancellation', async () => {
    const waiter = await insertAccount('check.late.cancel', 'WAITER', true);
    const authorization = await signIn('check.late.cancel');
    const allowed = await createPreparingOrder(authorization);
    const denied = await createPreparingOrder(authorization);

    const before = await lateCancel(allowed, authorization);
    expect(before.status).toBe(200);
    expect(before.body).toMatchObject({ status: 'CANCELLED', cancellation: { late: true, cancelledBy: { id: waiter } } });

    // Test data: the permission row is removed directly; PUT /users/{userId} does this through the API.
    await db.deleteFrom('user_permissions').where('user_id', '=', waiter).execute();

    const after = await lateCancel(denied, authorization);
    expect(after.status).toBe(403);
    expect(after.body).toMatchObject({ status: 403, code: 'LATE_CANCEL_NOT_PERMITTED' });
    const order = await db.selectFrom('orders').select('status').where('id', '=', denied).executeTakeFirstOrThrow();
    expect(order.status).toBe('PREPARING');
  });

  it('a permission granted after sign-in applies to the next request with the same token', async () => {
    const waiter = await insertAccount('check.late.grant', 'WAITER');
    const authorization = await signIn('check.late.grant');
    const orderId = await createPreparingOrder(authorization);
    expect((await lateCancel(orderId, authorization)).status).toBe(403);

    await db.insertInto('user_permissions').values({ user_id: waiter, permission: 'ORDER_LATE_CANCEL' }).execute();

    expect((await lateCancel(orderId, authorization)).status).toBe(200);
  });

  it('the role comes from the database: a token that claims MANAGER for a waiter account gets 403', async () => {
    const waiter = await insertAccount('check.role', 'WAITER');
    const forged = await signTestToken({ sub: waiter, role: 'MANAGER', permissions: [] });

    const response = await request(server)
      .post('/v1/ingredients')
      .set('Authorization', `Bearer ${forged}`)
      .send({ name: 'Basil', unit: 'g', lowStockThreshold: 10 });

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
  });
});
