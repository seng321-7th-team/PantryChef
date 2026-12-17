import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { CompiledQuery, Kysely } from 'kysely';
import request from 'supertest';
import type { App } from 'supertest/types';
import { signTestToken, TOKEN_CLAIMS_ACCOUNTS } from '../../test/support/auth-fixtures';
import { AccountAccessService } from '../auth/account-access.service';
import { kyselyReturning, unreachableKysely } from '../../test/support/fake-kysely';
import { AppModule } from '../app.module';
import { configureApp } from '../app.setup';
import { KYSELY } from '../database/database.constants';
import type { Database, Role } from '../database/database.types';

/**
 * GET /v1/orders and GET /v1/orders/{orderId} through the real HTTP pipeline (guards,
 * validation pipe, Problem Details filter) with a fake database driver.
 */

const USER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const ORDER_ID = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';

const ORDER_ROW = {
  id: ORDER_ID,
  order_number: '1042',
  status: 'PENDING',
  table_label: 'T12',
  note: null,
  total_price: '480.00',
  created_by: USER_ID,
  created_at: new Date('2026-11-05T18:30:00Z'),
  updated_at: new Date('2026-11-05T18:30:00Z'),
  preparation_started_at: null,
  ready_at: null,
  cancelled_by: null,
  cancelled_at: null,
  cancel_reason: null,
  previous_status: null,
  late_cancellation: null,
};

const ORDER_BODY = {
  id: ORDER_ID,
  orderNumber: 1042,
  tableLabel: 'T12',
  status: 'PENDING',
  items: [
    {
      id: '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a01',
      menuItemId: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01',
      menuItemName: 'Margherita Pizza',
      quantity: 2,
      unitPrice: 240,
      recipeVersion: 3,
    },
  ],
  totalPrice: 480,
  createdBy: { id: USER_ID, username: 'waiter01', fullName: 'Demo Waiter' },
  createdAt: '2026-11-05T18:30:00.000Z',
  updatedAt: '2026-11-05T18:30:00.000Z',
  statusHistory: [
    {
      toStatus: 'PENDING',
      changedBy: { id: USER_ID, username: 'waiter01', fullName: 'Demo Waiter' },
      changedAt: '2026-11-05T18:30:00.000Z',
    },
  ],
};

/** A database with one PENDING order, answering the repository queries. */
function oneOrderDatabase(queries: CompiledQuery[] = []): Kysely<Database> {
  return kyselyReturning((query) => {
    queries.push(query);
    const { sql, parameters } = query;
    if (sql.startsWith('select count(*)')) {
      return [{ total: '1' }];
    }
    if (sql.includes('from "orders" where "orders"."id" = $1')) {
      return parameters[0] === ORDER_ID ? [ORDER_ROW] : [];
    }
    if (sql.includes('from "orders"')) {
      return [ORDER_ROW];
    }
    if (sql.includes('from "order_items"')) {
      return [
        {
          id: '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a01',
          order_id: ORDER_ID,
          menu_item_id: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01',
          recipe_version: 3,
          menu_item_name_snapshot: 'Margherita Pizza',
          quantity: 2,
          unit_price: '240.00',
          note: null,
        },
      ];
    }
    if (sql.includes('from "order_status_history"')) {
      return [
        {
          id: '1a2b3c4d-0000-4000-8000-000000000001',
          order_id: ORDER_ID,
          from_status: null,
          to_status: 'PENDING',
          changed_by: USER_ID,
          changed_at: new Date('2026-11-05T18:30:00Z'),
          reason: null,
        },
      ];
    }
    if (sql.includes('from "users"')) {
      return [{ id: USER_ID, username: 'waiter01', full_name: 'Demo Waiter' }];
    }
    return [];
  });
}

async function startApp(db: Kysely<Database>): Promise<NestExpressApplication> {
  // The fake database has no users table for the per-request account check; the token's claims stand in for it.
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(KYSELY)
    .useValue(db)
    .overrideProvider(AccountAccessService)
    .useValue(TOKEN_CLAIMS_ACCOUNTS)
    .compile();
  const app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ logger: false }));
  await app.init();
  return app;
}

function tokenFor(role: Role): Promise<string> {
  return signTestToken({ sub: USER_ID, role, permissions: [] });
}

describe('OrdersController (HTTP)', () => {
  let app: NestExpressApplication;
  let server: App;
  let queries: CompiledQuery[];
  let token: string;

  afterEach(async () => {
    await app.close();
  });

  describe('with a database that holds one order', () => {
    beforeEach(async () => {
      queries = [];
      app = await startApp(oneOrderDatabase(queries));
      server = app.getHttpServer();
      token = await tokenFor('WAITER');
    });

    it.each<Role>(['MANAGER', 'CHEF', 'WAITER'])('GET /v1/orders returns an OrderPage to %s', async (role) => {
      const response = await request(server)
        .get('/v1/orders')
        .set('Authorization', `Bearer ${await tokenFor(role)}`)
        .expect(200);

      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.body).toStrictEqual({
        items: [ORDER_BODY],
        page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      });
    });

    it.each<Role>(['MANAGER', 'CHEF', 'WAITER'])('GET /v1/orders/{orderId} returns the Order to %s', async (role) => {
      const response = await request(server)
        .get(`/v1/orders/${ORDER_ID}`)
        .set('Authorization', `Bearer ${await tokenFor(role)}`)
        .expect(200);

      expect(response.body).toStrictEqual(ORDER_BODY);
      expect(Object.keys(response.body as object)).toEqual(Object.keys(ORDER_BODY));
    });

    it('GET /v1/orders passes the repeated status, createdBy, from, to, sort, page and size', async () => {
      await request(server)
        .get('/v1/orders')
        .query(
          'status=PENDING&status=PREPARING&createdBy=' +
            USER_ID +
            '&from=2026-12-01T12:00:00%2B03:00&to=2026-12-02T00:00:00Z&sort=createdAt&page=1&size=5&expand=items',
        )
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(queries[1].sql).toContain('order by "orders"."created_at" asc');
      expect(queries[1].parameters).toEqual([
        'PENDING',
        'PREPARING',
        USER_ID,
        '2026-12-01T09:00:00Z',
        '2026-12-02T00:00:00Z',
        5,
        0,
      ]);
    });

    it('GET /v1/orders returns 400 VALIDATION_FAILED with errors[] for invalid parameters', async () => {
      const response = await request(server)
        .get('/v1/orders?status=PENDING&status=PENDING&size=101&page=0&createdBy=me&from=today&sort=name')
        .set('Authorization', `Bearer ${token}`)
        .expect(400);

      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({
        type: '/problems/validation-failed',
        status: 400,
        code: 'VALIDATION_FAILED',
        instance: '/v1/orders',
      });
      const fields = (response.body as { errors: { field: string }[] }).errors.map((error) => error.field);
      expect([...new Set(fields)].sort()).toEqual(['createdBy', 'from', 'page', 'size', 'sort', 'status']);
      expect(queries).toHaveLength(0);
    });

    it('GET /v1/orders/{orderId} returns 400 VALIDATION_FAILED for an ID that is not a UUID', async () => {
      const response = await request(server)
        .get('/v1/orders/1042')
        .set('Authorization', `Bearer ${token}`)
        .expect(400);

      expect(response.body).toMatchObject({ status: 400, code: 'VALIDATION_FAILED', instance: '/v1/orders/1042' });
      expect((response.body as { errors: unknown }).errors).toEqual([{ field: 'orderId', message: expect.any(String) }]);
      expect(queries).toHaveLength(0);
    });

    it('GET /v1/orders/{orderId} returns 404 RESOURCE_NOT_FOUND for an unknown ID', async () => {
      const unknown = '00000000-0000-4000-8000-000000000000';

      const response = await request(server)
        .get(`/v1/orders/${unknown}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);

      expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(response.body).toMatchObject({
        type: '/problems/resource-not-found',
        title: 'Resource not found',
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: `Order ${unknown} does not exist.`,
        instance: `/v1/orders/${unknown}`,
        traceId: expect.any(String),
      });
    });

    it.each(['/v1/orders', `/v1/orders/${ORDER_ID}`, '/v1/orders?size=0', '/v1/orders/not-a-uuid'])(
      'GET %s returns 401 UNAUTHENTICATED without a token, before validation',
      async (path) => {
        const response = await request(server).get(path).expect(401);

        expect(response.body).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
        expect(queries).toHaveLength(0);
      },
    );
  });

  describe('with an unreachable database', () => {
    beforeEach(async () => {
      app = await startApp(unreachableKysely());
      server = app.getHttpServer();
      token = await tokenFor('CHEF');
    });

    it.each(['/v1/orders', `/v1/orders/${ORDER_ID}`])('GET %s returns 503 SERVICE_UNAVAILABLE with Retry-After', async (path) => {
      const response = await request(server).get(path).set('Authorization', `Bearer ${token}`).expect(503);

      expect(response.headers['retry-after']).toBe('5');
      expect(response.body).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    });
  });
});
