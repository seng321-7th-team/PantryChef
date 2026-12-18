import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { Role } from '../src/database/database.types';
import { call, startApi } from './support/api-app';
import { reachableKysely } from './support/fake-kysely';

// Roles and parameter checks of the recipe, inventory and audit log endpoints, without a database. The
// answers themselves are checked on PostgreSQL in integration/stock-recipe-endpoints.integration.spec.ts.

const ID = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';

describe('recipe, inventory and audit log endpoints', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApi(reachableKysely(), { trustTokenClaims: true });
  });

  afterAll(() => app.close());

  const as = (role: Role, method: 'get' | 'post' | 'put', path: string, body?: object) =>
    call(app, { id: ID, role }, method, path, body);

  it.each([
    ['get', '/recipes', ['WAITER']],
    ['get', `/recipes/${ID}/versions`, ['WAITER']],
    ['put', `/recipes/${ID}`, ['WAITER', 'CHEF']],
    ['post', '/inventory/adjustments', ['WAITER', 'CHEF']],
    ['get', '/inventory/low-stock-alerts', ['WAITER', 'CHEF']],
    ['get', '/inventory/movements', ['WAITER', 'CHEF']],
    ['get', '/audit-logs', ['WAITER', 'CHEF']],
  ] as const)('%s %s is 403 for %j', async (method, path, roles) => {
    for (const role of roles) {
      const response = await as(role, method, path);
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
    }
  });

  it('needs an access token', async () => {
    const response = await request(app.getHttpServer()).get('/v1/inventory');
    expect(response.status).toBe(401);
  });

  it.each([
    ['/inventory?page=0', 'page'],
    ['/inventory?page=9007199254740993', 'page'],
    ['/inventory?size=101', 'size'],
    ['/inventory?size=', 'size'],
    ['/inventory?active=yes', 'active'],
    ['/inventory?lowStock=1', 'lowStock'],
    [`/inventory?search=${'a'.repeat(101)}`, 'search'],
    ['/inventory?search=a%00', 'search'],
    ['/inventory/movements?ingredientId=42', 'ingredientId'],
    ['/inventory/movements?orderId=42', 'orderId'],
    ['/inventory/movements?type=reserve', 'type'],
    ['/inventory/movements?from=2026-12-01', 'from'],
    ['/inventory/movements?to=2026-02-30T00:00:00Z', 'to'],
    ['/audit-logs?action=LOGIN', 'action'],
    ['/audit-logs?entityId=42', 'entityId'],
    ['/audit-logs?from=yesterday', 'from'],
    ['/audit-logs?size=101', 'size'],
    ['/ingredients/42/stock', 'ingredientId'],
    ['/recipes?ingredientId=42', 'ingredientId'],
    ['/recipes/42', 'menuItemId'],
    ['/recipes/42/versions', 'menuItemId'],
    [`/recipes/${ID}/versions?size=1.5`, 'size'],
  ])('GET %s is 400 VALIDATION_FAILED on %s', async (path, field) => {
    const response = await as('MANAGER', 'get', path);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    const { errors } = response.body as { errors: Array<{ field: string }> };
    expect([...new Set(errors.map((error) => error.field))]).toEqual([field]);
  });

  it.each([
    ['post', '/inventory/adjustments', { ingredientId: ID, quantityDelta: 0, reason: 'OTHER' }, 'quantityDelta'],
    ['post', '/inventory/adjustments', { ingredientId: ID, quantityDelta: 1, reason: 'OTHER', note: null }, 'note'],
    ['post', '/inventory/adjustments', { ingredientId: ID, quantityDelta: 1, reason: 'OTHER', note: 'a\0' }, 'note'],
    ['post', '/inventory/adjustments', { ingredientId: ID, quantityDelta: 1, reason: 'OTHER', onHand: 5 }, 'onHand'],
    ['put', `/recipes/${ID}`, { lines: [] }, 'lines'],
  ] as const)('%s %s with %j is 422 VALIDATION_FAILED on %s', async (method, path, body, field) => {
    const response = await as('MANAGER', method, path, body);
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    const { errors } = response.body as { errors: Array<{ field: string }> };
    expect([...new Set(errors.map((error) => error.field))]).toEqual([field]);
  });
});
