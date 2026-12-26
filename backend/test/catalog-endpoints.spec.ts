import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { Role } from '../src/database/database.types';
import { call, startApi } from './support/api-app';
import { reachableKysely } from './support/fake-kysely';

// Authentication, roles and request validation of the ingredient and menu item endpoints, without a
// database: each case is rejected before a service runs. The answers themselves are checked on
// PostgreSQL in integration/catalog-endpoints.integration.spec.ts.

const ID = '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51';
const INGREDIENT = { name: 'Tomato', unit: 'g', lowStockThreshold: 500 };
const INGREDIENT_UPDATE = { ...INGREDIENT, active: true };
const MENU_ITEM = { name: 'Tomato Soup', price: 80, recipe: { lines: [{ ingredientId: ID, quantity: 300 }] } };
const MENU_ITEM_UPDATE = { name: 'Tomato Soup', price: 80, active: true };

type Method = 'get' | 'post' | 'put' | 'delete';

describe('ingredient and menu item endpoints', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApi(reachableKysely(), { trustTokenClaims: true });
  });

  afterAll(() => app.close());

  const as = (role: Role, method: Method, path: string, body?: object) => call(app, { id: ID, role }, method, path, body);

  const fields = (body: unknown) => [...new Set((body as { errors: Array<{ field: string }> }).errors.map((error) => error.field))];

  it.each([
    ['get', '/v1/ingredients', undefined],
    ['get', `/v1/ingredients/${ID}`, undefined],
    ['post', '/v1/ingredients', INGREDIENT],
    ['put', `/v1/ingredients/${ID}`, INGREDIENT_UPDATE],
    ['delete', `/v1/ingredients/${ID}`, undefined],
    ['get', '/v1/menu-items', undefined],
    ['get', `/v1/menu-items/${ID}`, undefined],
    ['post', '/v1/menu-items', MENU_ITEM],
    ['put', `/v1/menu-items/${ID}`, MENU_ITEM_UPDATE],
    ['delete', `/v1/menu-items/${ID}`, undefined],
  ] as const)('%s %s is 401 without an access token', async (method, path, body) => {
    const pending = request(app.getHttpServer())[method](path);
    const response = await (body === undefined ? pending : pending.send(body));
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it.each([
    ['post', '/ingredients', INGREDIENT],
    ['put', `/ingredients/${ID}`, INGREDIENT_UPDATE],
    ['delete', `/ingredients/${ID}`, undefined],
    ['post', '/menu-items', MENU_ITEM],
    ['put', `/menu-items/${ID}`, MENU_ITEM_UPDATE],
    ['delete', `/menu-items/${ID}`, undefined],
  ] as const)('%s %s is 403 for CHEF and WAITER', async (method, path, body) => {
    for (const role of ['CHEF', 'WAITER'] as const) {
      const response = await as(role, method, path, body);
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
    }
  });

  it.each([
    ['/ingredients?page=0', 'page'],
    ['/ingredients?size=101', 'size'],
    ['/ingredients?active=yes', 'active'],
    [`/ingredients?search=${'a'.repeat(101)}`, 'search'],
    ['/ingredients?search=a%00', 'search'],
    ['/ingredients/42', 'ingredientId'],
    ['/menu-items?page=1.5', 'page'],
    ['/menu-items?size=0', 'size'],
    ['/menu-items?active=1', 'active'],
    ['/menu-items?search=a%00', 'search'],
    ['/menu-items/not-a-uuid', 'menuItemId'],
  ])('GET %s is 400 VALIDATION_FAILED on %s', async (path, field) => {
    const response = await as('WAITER', 'get', path);
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(fields(response.body)).toEqual([field]);
  });

  it.each([
    ['put', '/ingredients/42', INGREDIENT_UPDATE],
    ['delete', '/ingredients/42', undefined],
  ] as const)('%s %s is 400 VALIDATION_FAILED on ingredientId', async (method, path, body) => {
    const response = await as('MANAGER', method, path, body);
    expect(response.status).toBe(400);
    expect(fields(response.body)).toEqual(['ingredientId']);
  });

  it.each([
    [{ ...INGREDIENT, name: '   ' }, 'name'],
    [{ ...INGREDIENT, name: 'Tom\0ato' }, 'name'],
    [{ ...INGREDIENT, unit: 'kg' }, 'unit'],
    [{ ...INGREDIENT, lowStockThreshold: -1 }, 'lowStockThreshold'],
    [{ ...INGREDIENT, onHand: 100 }, 'onHand'],
  ])('POST /ingredients with %j is 422 VALIDATION_FAILED on %s', async (body, field) => {
    const response = await as('MANAGER', 'post', '/ingredients', body);
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(fields(response.body)).toEqual([field]);
  });

  it.each([
    [INGREDIENT, 'active'],
    [{ ...INGREDIENT_UPDATE, active: 'no' }, 'active'],
    [{ ...INGREDIENT_UPDATE, unit: 'kg' }, 'unit'],
  ])('PUT /ingredients/{id} with %j is 422 VALIDATION_FAILED on %s', async (body, field) => {
    const response = await as('MANAGER', 'put', `/ingredients/${ID}`, body);
    expect(response.status).toBe(422);
    expect(fields(response.body)).toEqual([field]);
  });

  it.each([
    [{ ...MENU_ITEM, name: '' }, 'name'],
    [{ ...MENU_ITEM, price: 1.234 }, 'price'],
    [{ ...MENU_ITEM, price: 10_000_000_000 }, 'price'],
    [{ name: 'Tomato Soup', price: 80 }, 'recipe'],
    [{ ...MENU_ITEM, recipe: { lines: [] } }, 'recipe.lines'],
    [{ ...MENU_ITEM, featured: true }, 'featured'],
  ])('POST /menu-items with %j is 422 VALIDATION_FAILED on %s', async (body, field) => {
    const response = await as('MANAGER', 'post', '/menu-items', body);
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(fields(response.body)).toEqual([field]);
  });

  it.each([
    ['put', '/menu-items/not-a-uuid', MENU_ITEM_UPDATE],
    ['delete', '/menu-items/not-a-uuid', undefined],
  ] as const)('%s %s is 400 VALIDATION_FAILED on menuItemId', async (method, path, body) => {
    const response = await as('MANAGER', method, path, body);
    expect(response.status).toBe(400);
    expect(fields(response.body)).toEqual(['menuItemId']);
  });

  it.each([
    [{ ...MENU_ITEM_UPDATE, name: '   ' }, 'name'],
    [{ ...MENU_ITEM_UPDATE, name: 'a'.repeat(101) }, 'name'],
    [{ ...MENU_ITEM_UPDATE, description: null }, 'description'],
    [{ ...MENU_ITEM_UPDATE, price: -1 }, 'price'],
    [{ ...MENU_ITEM_UPDATE, price: 1.234 }, 'price'],
    [{ name: 'Tomato Soup', price: 80 }, 'active'],
    [{ ...MENU_ITEM_UPDATE, active: 'false' }, 'active'],
    [{ ...MENU_ITEM_UPDATE, recipe: MENU_ITEM.recipe }, 'recipe'],
  ])('PUT /menu-items/{id} with %j is 422 VALIDATION_FAILED on %s', async (body, field) => {
    const response = await as('MANAGER', 'put', `/menu-items/${ID}`, body);
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(fields(response.body)).toEqual([field]);
  });
});
