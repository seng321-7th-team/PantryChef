import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { signTestToken, TOKEN_CLAIMS_ACCOUNTS } from '../../test/support/auth-fixtures';
import { AccountAccessService } from '../auth/account-access.service';
import { reachableKysely } from '../../test/support/fake-kysely';
import { AppModule } from '../app.module';
import { configureApp } from '../app.setup';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import { KYSELY } from '../database/database.constants';
import type { Permission, Role } from '../database/database.types';
import { OrderStatusUpdateDto } from './dto/order-status-update.dto';
import { OrderStatusService, type UpdateOrderStatusCommand, type UpdateOrderStatusResult } from './order-status.service';

/**
 * PATCH /v1/orders/{orderId}/status through the real HTTP pipeline of AppModule (guards,
 * `@OrderStatusRequestParams()`, validation pipe, Problem Details filter) with a fake
 * OrderStatusService. The PostgreSQL flow is tested in test/integration/orders-status*.integration.spec.ts.
 */

const USER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const ORDER_ID = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';
const KEY = 'status-key-0001';
const ORDER = { id: ORDER_ID, orderNumber: 1042, status: 'PREPARING' };
const PATH = `/v1/orders/${ORDER_ID}/status`;

function ok(replayed: boolean): UpdateOrderStatusResult {
  return { status: 200, body: ORDER, headers: {}, replayed };
}

describe('OrderStatusController (HTTP)', () => {
  let app: NestExpressApplication;
  let server: App;
  let updateStatus: jest.Mock<Promise<UpdateOrderStatusResult>, [UpdateOrderStatusCommand]>;

  beforeAll(async () => {
    updateStatus = jest.fn<Promise<UpdateOrderStatusResult>, [UpdateOrderStatusCommand]>();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KYSELY)
      .useValue(reachableKysely())
      .overrideProvider(AccountAccessService)
      .useValue(TOKEN_CLAIMS_ACCOUNTS)
      .overrideProvider(OrderStatusService)
      .useValue({ updateStatus })
      .compile();
    app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ logger: false }));
    await app.init();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    updateStatus.mockReset();
    updateStatus.mockResolvedValue(ok(false));
  });

  interface Call {
    role?: Role | null;
    permissions?: Permission[];
    headers?: Record<string, string>;
    path?: string;
    body?: unknown;
  }

  async function patch({ role = 'CHEF', permissions = [], headers = {}, path = PATH, body = { status: 'PREPARING' } }: Call = {}) {
    let pending = request(server).patch(path);
    if (role !== null) {
      pending = pending.set('Authorization', `Bearer ${await signTestToken({ sub: USER_ID, role, permissions })}`);
    }
    for (const [name, value] of Object.entries(headers)) {
      pending = pending.set(name, value);
    }
    return pending.send(body as object);
  }

  it('answers 200 with the Order, without Idempotent-Replayed', async () => {
    const response = await patch();

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.headers['idempotent-replayed']).toBeUndefined();
    expect(response.headers.location).toBeUndefined();
    expect(response.body).toEqual(ORDER);
  });

  it('passes the caller with role and permissions, the order id, the key and the validated body', async () => {
    await patch({
      role: 'WAITER',
      permissions: ['ORDER_LATE_CANCEL'],
      headers: { 'Idempotency-Key': `  ${KEY}  ` },
      body: { status: 'CANCELLED', reason: 'Customer left' },
    });

    expect(updateStatus).toHaveBeenCalledTimes(1);
    const [command] = updateStatus.mock.calls[0];
    expect(command).toEqual({
      user: { id: USER_ID, role: 'WAITER', permissions: ['ORDER_LATE_CANCEL'] },
      orderId: ORDER_ID,
      idempotencyKey: KEY,
      update: { status: 'CANCELLED', reason: 'Customer left' },
    });
    expect(command.update).toBeInstanceOf(OrderStatusUpdateDto);
  });

  it('passes no key when the header is not sent', async () => {
    await patch();

    expect(updateStatus.mock.calls[0][0]).not.toHaveProperty('idempotencyKey');
  });

  it('answers a replay with 200 and Idempotent-Replayed: true', async () => {
    updateStatus.mockResolvedValue(ok(true));

    const response = await patch({ headers: { 'Idempotency-Key': KEY } });

    expect(response.status).toBe(200);
    expect(response.headers['idempotent-replayed']).toBe('true');
    expect(response.body).toEqual(ORDER);
  });

  /** What Express and Node add to every JSON answer; none of them comes from the controller. */
  const TRANSPORT_HEADERS = ['connection', 'content-length', 'content-type', 'date', 'etag'];

  it.each<[string, boolean, string[]]>([
    ['the first request', false, []],
    ['a replay', true, ['idempotent-replayed']],
  ])('sends no header besides Idempotent-Replayed on %s', async (_case, replayed, own) => {
    updateStatus.mockResolvedValue(ok(replayed));

    const response = await patch({ headers: { 'Idempotency-Key': KEY } });

    expect(response.status).toBe(200);
    expect(new Set(Object.keys(response.headers))).toEqual(new Set([...TRANSPORT_HEADERS, ...own]));
  });

  it.each<Role>(['WAITER', 'CHEF', 'MANAGER'])('lets %s reach the service: the target decides the role check', async (role) => {
    const response = await patch({ role });

    expect(response.status).toBe(200);
    expect(updateStatus).toHaveBeenCalledTimes(1);
  });

  describe('error precedence of the HTTP layer (steps 1 and 2)', () => {
    it('step 1 before step 2: no token and an invalid orderId, key and body → 401', async () => {
      const response = await patch({ role: null, path: '/v1/orders/42/status', headers: { 'Idempotency-Key': 'short' }, body: { status: 'X' } });

      expect(response.status).toBe(401);
      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
      expect(updateStatus).not.toHaveBeenCalled();
    });

    it('400 for an orderId that is not a UUID, before an invalid body (422)', async () => {
      const response = await patch({ path: '/v1/orders/42/status', body: { status: 'PENDING' } });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        instance: '/v1/orders/42/status',
        errors: [{ field: 'orderId', message: 'orderId must be a UUID' }],
      });
      expect(updateStatus).not.toHaveBeenCalled();
    });

    it.each([
      ['empty', ''],
      ['7 characters', 'k'.repeat(7)],
      ['65 characters', 'k'.repeat(65)],
    ])('400 for an Idempotency-Key that is %s, before an invalid body (422)', async (_case, key) => {
      const response = await patch({ headers: { 'Idempotency-Key': key }, body: { status: 'PENDING' } });

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ field: 'Idempotency-Key' }] });
      expect(updateStatus).not.toHaveBeenCalled();
    });

    it('400 naming both parameters when orderId and the key are invalid', async () => {
      const response = await patch({ path: '/v1/orders/42/status', headers: { 'Idempotency-Key': 'short' } });

      expect(response.status).toBe(400);
      expect((response.body as { errors: Array<{ field: string }> }).errors.map((error) => error.field)).toEqual(['orderId', 'Idempotency-Key']);
    });

    it('400 BAD_REQUEST for malformed JSON', async () => {
      const token = await signTestToken({ sub: USER_ID, role: 'CHEF', permissions: [] });
      const response = await request(server)
        .patch(PATH)
        .set('Authorization', `Bearer ${token}`)
        .set('Content-Type', 'application/json')
        .send('{"status":');

      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'BAD_REQUEST' });
      expect(updateStatus).not.toHaveBeenCalled();
    });

    it('422 VALIDATION_FAILED with errors[] for an invalid body, NUL characters included, before the order is looked at', async () => {
      const response = await patch({ body: { status: 'CANCELLED', reason: 'no\u0000reason', extra: 1 } });

      expect(response.status).toBe(422);
      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect((response.body as { errors: Array<{ field: string }> }).errors.map((error) => error.field).sort()).toEqual(['extra', 'reason']);
      expect(updateStatus).not.toHaveBeenCalled();
    });

    it.each([
      ['2 characters', 'ab'],
      ['501 characters', 'r'.repeat(501)],
    ])('422 VALIDATION_FAILED for a reason of %s', async (_case, reason) => {
      const response = await patch({ body: { status: 'CANCELLED', reason } });

      expect(response.status).toBe(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ field: 'reason' }] });
    });
  });

  it('passes the service problems through as problem+json (409 INVALID_STATUS_TRANSITION)', async () => {
    updateStatus.mockRejectedValue(
      new ProblemException(409, ErrorCode.INVALID_STATUS_TRANSITION, 'Invalid status transition', {
        detail: 'Order 1042 is already PREPARING; stock was not deducted again.',
      }),
    );

    const response = await patch();

    expect(response.status).toBe(409);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(response.headers['idempotent-replayed']).toBeUndefined();
    expect(response.body).toMatchObject({
      type: '/problems/invalid-status-transition',
      code: 'INVALID_STATUS_TRANSITION',
      instance: PATH,
      detail: 'Order 1042 is already PREPARING; stock was not deducted again.',
    });
  });
});
