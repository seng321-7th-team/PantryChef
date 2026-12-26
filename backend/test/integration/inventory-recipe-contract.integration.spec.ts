import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { Role } from '../../src/database/database.types';
import { signTestToken } from '../support/auth-fixtures';
import { startApi } from '../support/api-app';
import {
  inventoryItemPageSchemaViolations,
  problemSchemaViolations,
  recipePageSchemaViolations,
  recipeSchemaViolations,
  stockMovementPageSchemaViolations,
  stockMovementSchemaViolations,
} from '../support/contract-shapes';
import { insertIngredient, insertMenuItem, insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

/**
 * The inventory and recipe changes of S4-31 (#313) over HTTP and against the schemas of api/openapi.yaml
 * 0.5.0: `ingredientName` and `unit` in every `StockMovement`, the guaranteed order of `GET /inventory`,
 * and `PUT /recipes/{menuItemId}` with unchanged lines. The service rules behind them are tested in
 * history.integration.spec.ts and recipes.integration.spec.ts; this file checks what clients receive.
 */
describeWithDatabase('inventory and recipe responses against contract 0.5.0', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let app: NestExpressApplication;
  const users = {} as Record<Role, string>;
  let keyNumber = 0;

  beforeAll(async () => {
    database = await createTestDatabase('stock_recipe_contract');
    app = await startApi(database.db);
    for (const role of ['MANAGER', 'CHEF', 'WAITER'] as const) {
      users[role] = await insertUser(database.db, role);
    }
  });

  // Closing the application also closes the pool (DatabaseModule).
  afterAll(() => app?.close());

  async function send(role: Role, method: 'get' | 'post' | 'put' | 'patch', path: string, body?: object) {
    const token = await signTestToken({ sub: users[role], role, permissions: [] });
    let pending = request(app.getHttpServer())[method](`/v1${path}`).set('Authorization', `Bearer ${token}`);
    if (method === 'post' && path === '/orders') {
      keyNumber += 1;
      pending = pending.set('Idempotency-Key', `s4-18-contract-${keyNumber}`);
    }
    return body === undefined ? pending : pending.send(body);
  }

  function expectProblem(response: request.Response, status: number, code: string): void {
    expect(response.status).toBe(status);
    expect(response.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(response.body).toMatchObject({ status, code });
    expect(problemSchemaViolations(response.body)).toEqual([]);
  }

  it('names the ingredient and its unit in every kind of stock movement', async () => {
    const name = 'Contract Milk';
    const ingredientId = await insertIngredient(database.db, { name, unit: 'ml' });

    const opening = await send('MANAGER', 'post', '/inventory/adjustments', { ingredientId, quantityDelta: 1000, reason: 'INITIAL_STOCK' });
    expect(opening.status).toBe(201);
    expect(stockMovementSchemaViolations(opening.body)).toEqual([]);
    expect(opening.body).toMatchObject({ type: 'ADJUSTMENT', ingredientName: name, unit: 'ml' });

    const menuItem = await send('MANAGER', 'post', '/menu-items', {
      name: 'Contract Latte',
      price: 90,
      recipe: { lines: [{ ingredientId, quantity: 200 }] },
    });
    expect(menuItem.status).toBe(201);
    const order = { items: [{ menuItemId: (menuItem.body as { id: string }).id, quantity: 1 }] };
    const cancelled = await send('WAITER', 'post', '/orders', order);
    const prepared = await send('WAITER', 'post', '/orders', order);
    expect([cancelled.status, prepared.status]).toEqual([201, 201]);
    const orderId = (response: request.Response) => (response.body as { id: string }).id;
    expect((await send('WAITER', 'patch', `/orders/${orderId(cancelled)}/status`, { status: 'CANCELLED' })).status).toBe(200);
    expect((await send('CHEF', 'patch', `/orders/${orderId(prepared)}/status`, { status: 'PREPARING' })).status).toBe(200);

    const history = await send('MANAGER', 'get', `/inventory/movements?ingredientId=${ingredientId}`);
    expect(history.status).toBe(200);
    expect(stockMovementPageSchemaViolations(history.body)).toEqual([]);
    const { items } = history.body as { items: Array<{ type: string; ingredientName: string; unit: string }> };
    expect(items.map((item) => item.type).sort()).toEqual(['ADJUSTMENT', 'CONSUME', 'RELEASE', 'RESERVE', 'RESERVE']);
    expect(items.every((item) => item.ingredientName === name && item.unit === 'ml')).toBe(true);
  });

  it('lists stock levels by lower(name), so letter case does not change the order, and pages stay stable', async () => {
    const prefix = 'Contract order';
    for (const name of [`${prefix} b`, `${prefix} C`, `${prefix} A`]) {
      await insertIngredient(database.db, { name });
    }

    const all = await send('WAITER', 'get', `/inventory?search=${encodeURIComponent(prefix)}`);
    expect(all.status).toBe(200);
    expect(inventoryItemPageSchemaViolations(all.body)).toEqual([]);
    const names = (all.body as { items: Array<{ ingredientName: string }> }).items.map((item) => item.ingredientName);
    // Code unit order would be A, C, b.
    expect(names).toEqual([`${prefix} A`, `${prefix} b`, `${prefix} C`]);

    const pages: string[] = [];
    for (const page of [1, 2, 3]) {
      const response = await send('WAITER', 'get', `/inventory?search=${encodeURIComponent(prefix)}&size=1&page=${page}`);
      expect(inventoryItemPageSchemaViolations(response.body)).toEqual([]);
      pages.push(...(response.body as { items: Array<{ ingredientName: string }> }).items.map((item) => item.ingredientName));
    }
    expect(pages).toEqual(names);
  });

  it('answers 200 to PUT /recipes/{menuItemId} with the current lines and publishes no version', async () => {
    const flour = await insertIngredient(database.db, { name: 'Contract Flour', unit: 'g' });
    const egg = await insertIngredient(database.db, { name: 'Contract Egg', unit: 'piece' });
    const menuItemId = await insertMenuItem(database.db, { name: 'Contract Cake' });
    const path = `/recipes/${menuItemId}`;
    const lines = [
      { ingredientId: flour, quantity: 250 },
      { ingredientId: egg, quantity: 2 },
    ];

    const first = await send('MANAGER', 'put', path, { lines });
    expect(first.status).toBe(200);
    expect(recipeSchemaViolations(first.body)).toEqual([]);

    const same = await send('MANAGER', 'put', path, { lines: [...lines].reverse() });
    expect(same.status).toBe(200);
    expect(recipeSchemaViolations(same.body)).toEqual([]);
    expect(same.body).toEqual(first.body);
    expect(same.body).toMatchObject({ version: 1, current: true });

    const versions = await send('CHEF', 'get', `${path}/versions`);
    expect(versions.status).toBe(200);
    expect(recipePageSchemaViolations(versions.body)).toEqual([]);
    expect(versions.body).toMatchObject({ items: [{ version: 1 }], page: { totalItems: 1 } });
    expect((await send('WAITER', 'get', path)).body).toEqual(first.body);
  });

  it('answers the inventory and recipe business errors as Problem Details', async () => {
    const unknown = '00000000-0000-4000-8000-000000000000';
    const stocked = await insertIngredient(database.db, { name: 'Contract Salt', unit: 'g' });
    const inactive = await insertIngredient(database.db, { name: 'Contract Retired', active: false });
    const opening = { ingredientId: stocked, quantityDelta: 10, reason: 'INITIAL_STOCK' };
    expect((await send('MANAGER', 'post', '/inventory/adjustments', opening)).status).toBe(201);

    expectProblem(await send('MANAGER', 'post', '/inventory/adjustments', opening), 409, 'DUPLICATE_RESOURCE');
    expectProblem(
      await send('MANAGER', 'post', '/inventory/adjustments', { ingredientId: stocked, quantityDelta: -11, reason: 'WASTE' }),
      409,
      'NEGATIVE_AVAILABLE_STOCK',
    );
    expectProblem(
      await send('MANAGER', 'put', `/ingredients/${stocked}`, { name: 'Contract Salt', unit: 'piece', lowStockThreshold: 0, active: true }),
      409,
      'RESOURCE_IN_USE',
    );
    expectProblem(
      await send('MANAGER', 'put', `/recipes/${await insertMenuItem(database.db)}`, { lines: [{ ingredientId: inactive, quantity: 1 }] }),
      422,
      'INGREDIENT_INACTIVE',
    );
    expectProblem(await send('WAITER', 'get', `/ingredients/${unknown}/stock`), 404, 'RESOURCE_NOT_FOUND');
    expectProblem(await send('MANAGER', 'put', `/recipes/${unknown}`, { lines: [{ ingredientId: stocked, quantity: 1 }] }), 404, 'RESOURCE_NOT_FOUND');
  });
});
