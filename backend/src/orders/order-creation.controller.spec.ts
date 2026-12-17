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
import type { Role } from '../database/database.types';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService, type CreateOrderCommand, type CreateOrderResult } from './orders.service';

/**
 * POST /v1/orders through the real HTTP pipeline (guards, `@IdempotencyKey()`, validation pipe,
 * Problem Details filter) with a fake OrdersService. The PostgreSQL flow is tested in
 * test/integration/orders-create*.integration.spec.ts.
 */

const USER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const ORDER_ID = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';
const PIZZA = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01';
const KEY = 'order-key-0001';
const BODY = { tableLabel: 'T12', items: [{ menuItemId: PIZZA, quantity: 2, note: 'Extra crispy' }] };
const ORDER = { id: ORDER_ID, orderNumber: 1042, status: 'PENDING' };

function created(replayed: boolean): CreateOrderResult {
  return { status: 201, body: ORDER, headers: { Location: `/v1/orders/${ORDER_ID}` }, replayed };
}

describe('OrderCreationController (HTTP)', () => {
  let app: NestExpressApplication;
  let server: App;
  let createOrder: jest.Mock<Promise<CreateOrderResult>, [CreateOrderCommand]>;

  beforeAll(async () => {
    createOrder = jest.fn<Promise<CreateOrderResult>, [CreateOrderCommand]>();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KYSELY)
      .useValue(reachableKysely())
      .overrideProvider(AccountAccessService)
      .useValue(TOKEN_CLAIMS_ACCOUNTS)
      .overrideProvider(OrdersService)
      .useValue({ createOrder })
      .compile();
    app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ logger: false }));
    await app.init();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    createOrder.mockReset();
    createOrder.mockResolvedValue(created(false));
  });

  async function post(role: Role | undefined, headers: Record<string, string> = { 'Idempotency-Key': KEY }, body: unknown = BODY) {
    let pending = request(server).post('/v1/orders');
    if (role !== undefined) {
      pending = pending.set('Authorization', `Bearer ${await signTestToken({ sub: USER_ID, role, permissions: [] })}`);
    }
    for (const [name, value] of Object.entries(headers)) {
      pending = pending.set(name, value);
    }
    return pending.send(body as object);
  }

  it('answers a new order with 201, Location and the Order, without Idempotent-Replayed', async () => {
    const response = await post('WAITER');

    expect(response.status).toBe(201);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.headers.location).toBe(`/v1/orders/${ORDER_ID}`);
    expect(response.headers['idempotent-replayed']).toBeUndefined();
    expect(response.body).toEqual(ORDER);
  });

  it('passes the caller, the key and the validated body to the service', async () => {
    await post('WAITER', { 'Idempotency-Key': `  ${KEY}  ` });

    expect(createOrder).toHaveBeenCalledTimes(1);
    const [command] = createOrder.mock.calls[0];
    expect(command).toEqual({ userId: USER_ID, idempotencyKey: KEY, order: BODY });
    expect(command.order).toBeInstanceOf(CreateOrderDto);
  });

  it('answers a replay with 201, the saved Location and Idempotent-Replayed: true', async () => {
    createOrder.mockResolvedValue(created(true));

    const response = await post('WAITER');

    expect(response.status).toBe(201);
    expect(response.headers.location).toBe(`/v1/orders/${ORDER_ID}`);
    expect(response.headers['idempotent-replayed']).toBe('true');
    expect(response.body).toEqual(ORDER);
  });

  it('answers 401 UNAUTHENTICATED without a token', async () => {
    const response = await post(undefined);

    expect(response.status).toBe(401);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(createOrder).not.toHaveBeenCalled();
  });

  it.each<Role>(['CHEF', 'MANAGER'])('answers 403 FORBIDDEN to %s, before the header and body checks', async (role) => {
    const response = await post(role, {}, { items: [] });

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'FORBIDDEN', instance: '/v1/orders' });
    expect(createOrder).not.toHaveBeenCalled();
  });

  it('answers 400 BAD_REQUEST without Idempotency-Key, even with an invalid body', async () => {
    const response = await post('WAITER', {}, { items: [] });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'BAD_REQUEST', detail: 'The Idempotency-Key header is required.' });
    expect(createOrder).not.toHaveBeenCalled();
  });

  it.each([7, 65])('answers 400 VALIDATION_FAILED for a key of %i characters', async (length) => {
    const response = await post('WAITER', { 'Idempotency-Key': 'k'.repeat(length) });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED', errors: [{ field: 'Idempotency-Key' }] });
    expect(createOrder).not.toHaveBeenCalled();
  });

  it('answers 422 VALIDATION_FAILED with errors[] for an invalid body, NUL characters included', async () => {
    const response = await post('WAITER', { 'Idempotency-Key': KEY }, {
      note: 'no\u0000onions',
      items: [{ menuItemId: PIZZA, quantity: 0, note: '\u0000' }],
    });

    expect(response.status).toBe(422);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((response.body as { errors: Array<{ field: string }> }).errors.map((error) => error.field)).toEqual([
      'note',
      'items[0].quantity',
      'items[0].note',
    ]);
    expect(createOrder).not.toHaveBeenCalled();
  });

  it('passes the service problems through as problem+json (409 INSUFFICIENT_STOCK with shortages)', async () => {
    const shortages = [{ ingredientId: PIZZA, ingredientName: 'Mozzarella', unit: 'g', required: 500, available: 320 }];
    createOrder.mockRejectedValue(
      new ProblemException(409, ErrorCode.INSUFFICIENT_STOCK, 'Insufficient stock', {
        detail: 'The order needs more of 1 ingredient than is currently available.',
        extensions: { shortages },
      }),
    );

    const response = await post('WAITER');

    expect(response.status).toBe(409);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(response.headers.location).toBeUndefined();
    expect(response.body).toMatchObject({ code: 'INSUFFICIENT_STOCK', instance: '/v1/orders', shortages });
  });
});
