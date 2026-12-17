import type { NestExpressApplication } from '@nestjs/platform-express';
import { call, startApi } from '../support/api-app';
import { insertIngredient, insertUser } from '../support/fixtures';
import { createTestDatabase, describeWithDatabase, type TestDatabase } from '../support/test-database';

describeWithDatabase('low-stock inventory across PostgreSQL pages', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase | undefined;
  let app: NestExpressApplication | undefined;
  let manager: { id: string; role: 'MANAGER' };
  const belowThresholdIds: string[] = [];
  let boundaryId: string;
  let aboveThresholdId: string;
  let inactiveId: string;

  beforeAll(async () => {
    database = await createTestDatabase('inventory_low_stock');
    const { db } = database;
    manager = { id: await insertUser(db, 'MANAGER'), role: 'MANAGER' };
    // Insert in reverse name order so insertion order cannot satisfy the pagination assertions.
    for (let index = 51; index >= 1; index -= 1) {
      belowThresholdIds.unshift(await insertIngredient(db, {
        name: `Low stock ${String(index).padStart(2, '0')}`,
        onHand: 9,
        lowStockThreshold: 10,
      }));
    }
    boundaryId = await insertIngredient(db, {
      name: 'Threshold equal', onHand: 12, reserved: 2, lowStockThreshold: 10,
    });
    aboveThresholdId = await insertIngredient(db, {
      name: 'Threshold above', onHand: 11, lowStockThreshold: 10,
    });
    inactiveId = await insertIngredient(db, {
      name: 'Inactive low', active: false, onHand: 0, lowStockThreshold: 10,
    });
    app = await startApi(db);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    } else {
      await database?.destroy();
    }
  });

  async function get(path: string) {
    if (!app) throw new Error('Test API failed to start');
    const response = await call(app, manager, 'get', path);
    expect(response.status).toBe(200);
    return response.body;
  }

  it('A05 returns stable, complete active low-stock pages with global pagination totals', async () => {
    const expectedIds = [...belowThresholdIds, boundaryId];
    for (let round = 0; round < 2; round += 1) {
      const ids: string[] = [];
      for (let page = 1; page <= 4; page += 1) {
        const body = await get(`/inventory?active=true&lowStock=true&page=${page}&size=20`);
        const pageIds = body.items.map((item: { ingredientId: string }) => item.ingredientId);
        expect(body.page).toEqual({ number: page, size: 20, totalItems: 52, totalPages: 3 });
        expect(pageIds).toEqual(expectedIds.slice((page - 1) * 20, page * 20));
        ids.push(...pageIds);
      }
      expect(ids).toEqual(expectedIds);
      expect(new Set(ids).size).toBe(52);
    }
  });

  it('A06 returns all active alerts globally and uses available stock at the inclusive threshold', async () => {
    const alerts = await get('/inventory/low-stock-alerts');
    const ids = alerts.items.map((item: { ingredientId: string }) => item.ingredientId);
    expect(ids).toEqual([...belowThresholdIds, boundaryId]);
    expect(ids).not.toContain(inactiveId);
    expect(ids).not.toContain(aboveThresholdId);
    expect(alerts.items[51]).toMatchObject({
      ingredientId: boundaryId, onHand: 12, reserved: 2, available: 10, lowStockThreshold: 10, lowStock: true,
    });

    const inactive = await get('/inventory?active=false&size=20');
    expect(inactive.items).toEqual([expect.objectContaining({ ingredientId: inactiveId, lowStock: false })]);
    const filtered = await get('/inventory?active=false&lowStock=true&size=20');
    expect(filtered.items).toEqual([]);
    expect(filtered.page.totalItems).toBe(0);
  });
});
