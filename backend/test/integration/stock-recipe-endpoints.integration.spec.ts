import type { NestExpressApplication } from '@nestjs/platform-express';
import { call, startApi } from '../support/api-app';
import { insertIngredient, insertMenuItem, insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

describeWithDatabase('recipe and inventory endpoints on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;
  let app: NestExpressApplication;
  let manager: { id: string; role: 'MANAGER' };
  let waiter: { id: string; role: 'WAITER' };
  let chef: { id: string; role: 'CHEF' };

  beforeAll(async () => {
    database = await createTestDatabase('stock_recipe_endpoints');
    app = await startApi(database.db);
    manager = { id: await insertUser(database.db, 'MANAGER'), role: 'MANAGER' };
    waiter = { id: await insertUser(database.db, 'WAITER'), role: 'WAITER' };
    chef = { id: await insertUser(database.db, 'CHEF'), role: 'CHEF' };
  });

  // Closing the application also closes the pool (DatabaseModule).
  afterAll(() => app?.close());

  it('records the opening stock once and shows it in the stock level', async () => {
    const ingredientId = await insertIngredient(database.db, { name: 'Flour', lowStockThreshold: 500 });
    const opening = { ingredientId, quantityDelta: 1000, reason: 'INITIAL_STOCK' };

    const alerts = await call(app, manager, 'get', '/inventory/low-stock-alerts');
    expect(alerts.status).toBe(200);
    expect(alerts.body).toMatchObject({ items: [{ ingredientId, available: 0, lowStock: true }] });

    const created = await call(app, manager, 'post', '/inventory/adjustments', opening);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      ingredientId,
      type: 'ADJUSTMENT',
      quantity: 1000,
      onHandAfter: 1000,
      reason: 'INITIAL_STOCK',
      performedBy: { id: manager.id },
    });

    const repeated = await call(app, manager, 'post', '/inventory/adjustments', opening);
    expect(repeated.status).toBe(409);
    expect(repeated.body).toMatchObject({ code: 'DUPLICATE_RESOURCE' });

    const level = await call(app, waiter, 'get', `/ingredients/${ingredientId}/stock`);
    expect(level.status).toBe(200);
    expect(level.body).toMatchObject({ ingredientId, onHand: 1000, available: 1000, lowStock: false });

    const list = await call(app, waiter, 'get', '/inventory?search=FLO&active=true&lowStock=false&size=5');
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({
      items: [{ ingredientId }],
      page: { number: 1, size: 5, totalItems: 1, totalPages: 1 },
    });
  });

  it('shows an adjustment in the movement history and in the audit log', async () => {
    const ingredientId = await insertIngredient(database.db);
    const created = await call(app, manager, 'post', '/inventory/adjustments', {
      ingredientId,
      quantityDelta: 2.5,
      reason: 'PURCHASE_RECEIVED',
    });
    const movement = created.body as { createdAt: string };
    // An hour before and after the movement, as +03:00 local times.
    const around = (hours: number) =>
      encodeURIComponent(
        new Date(Date.parse(movement.createdAt) + (hours + 3) * 3_600_000).toISOString().replace('Z', '+03:00'),
      );

    const movements = `/inventory/movements?ingredientId=${ingredientId}&type=ADJUSTMENT`;
    const listed = await call(app, manager, 'get', `${movements}&from=${around(-1)}&to=${around(1)}`);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual({
      items: [created.body],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
    });
    const later = await call(app, manager, 'get', `${movements}&from=${around(1)}`);
    expect(later.body).toMatchObject({ items: [], page: { totalItems: 0 } });

    const audit = await call(
      app,
      manager,
      'get',
      `/audit-logs?action=STOCK_ADJUSTED&entityId=${ingredientId}&from=${around(-1)}&to=${around(1)}`,
    );
    expect(audit.status).toBe(200);
    expect(audit.body).toMatchObject({
      items: [{ action: 'STOCK_ADJUSTED', actor: { id: manager.id }, entityId: ingredientId, reason: 'PURCHASE_RECEIVED' }],
      page: { totalItems: 1 },
    });
  });

  it('accepts a long date fraction and gives an empty page when from is later than to', async () => {
    const ingredientId = await insertIngredient(database.db);
    const created = await call(app, manager, 'post', '/inventory/adjustments', {
      ingredientId,
      quantityDelta: 4,
      reason: 'PURCHASE_RECEIVED',
    });
    expect(created.status).toBe(201);
    const at = Date.parse((created.body as { createdAt: string }).createdAt);
    // Twelve fractional digits: the first nine are kept, the rest are dropped.
    const longFraction = (hours: number) =>
      encodeURIComponent(`${new Date(at + hours * 3_600_000).toISOString().slice(0, 23)}456789123Z`);
    const reads = [
      { path: `/inventory/movements?ingredientId=${ingredientId}`, item: { ingredientId } },
      { path: `/audit-logs?action=STOCK_ADJUSTED&entityId=${ingredientId}`, item: { entityId: ingredientId } },
    ];

    for (const { path, item } of reads) {
      const inside = await call(app, manager, 'get', `${path}&from=${longFraction(-1)}&to=${longFraction(1)}`);
      expect(inside.status).toBe(200);
      expect(inside.body).toMatchObject({ items: [item], page: { totalItems: 1 } });

      const reversed = await call(app, manager, 'get', `${path}&from=${longFraction(1)}&to=${longFraction(-1)}`);
      expect(reversed.status).toBe(200);
      expect(reversed.body).toMatchObject({ items: [], page: { totalItems: 0 } });
    }
  });

  it('publishes a new recipe version and lists both versions', async () => {
    const ingredientId = await insertIngredient(database.db);
    const menuItemId = await insertMenuItem(database.db);
    const path = `/recipes/${menuItemId}`;

    const first = await call(app, manager, 'put', path, { lines: [{ ingredientId, quantity: 200 }] });
    expect(first.status).toBe(200);
    const second = await call(app, manager, 'put', path, { lines: [{ ingredientId, quantity: 250.5 }] });
    expect(second.status).toBe(200);

    const current = await call(app, waiter, 'get', path);
    expect(current.status).toBe(200);
    expect(current.body).toEqual(second.body);
    expect(current.body).toMatchObject({ menuItemId, version: 2, lines: [{ ingredientId, quantity: 250.5 }] });

    // The recipe list and the version history are for MANAGER and CHEF.
    for (const reader of [manager, chef]) {
      const versions = await call(app, reader, 'get', `${path}/versions`);
      expect(versions.status).toBe(200);
      expect(versions.body).toMatchObject({ items: [{ version: 2 }, { version: 1 }], page: { totalItems: 2 } });

      const recipes = await call(app, reader, 'get', `/recipes?ingredientId=${ingredientId}`);
      expect(recipes.status).toBe(200);
      expect(recipes.body).toMatchObject({ items: [{ menuItemId, version: 2 }], page: { totalItems: 1 } });
    }
  });

  it('returns 404 for an unknown ingredient or menu item', async () => {
    const unknown = '00000000-0000-4000-8000-000000000000';
    const line = { ingredientId: await insertIngredient(database.db), quantity: 1 };

    const responses = [
      await call(app, manager, 'get', `/ingredients/${unknown}/stock`),
      await call(app, manager, 'get', `/recipes/${unknown}`),
      await call(app, manager, 'get', `/recipes/${unknown}/versions`),
      await call(app, manager, 'put', `/recipes/${unknown}`, { lines: [line] }),
      await call(app, manager, 'post', '/inventory/adjustments', {
        ingredientId: unknown,
        quantityDelta: 1,
        reason: 'OTHER',
      }),
    ];
    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
    }
  });
});
