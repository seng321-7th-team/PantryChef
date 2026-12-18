import type { NestExpressApplication } from '@nestjs/platform-express';
import type { InventoryItem, InventoryItemPage, LowStockAlertList } from '../../src/inventory/inventory.types';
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

  let fixtureRun = 0;

  beforeEach(async () => {
    app = undefined;
    database = undefined;
    belowThresholdIds.length = 0;
    fixtureRun += 1;
    database = await createTestDatabase(`inventory_low_stock_${fixtureRun}`);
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

  afterEach(async () => {
    if (app) {
      await app.close();
    } else {
      await database?.destroy();
    }
  });

  async function get<T>(path: string): Promise<T> {
    if (!app) throw new Error('Test API failed to start');
    const response = await call(app, manager, 'get', path);
    expect(response.status).toBe(200);
    return response.body as T;
  }

  it('A05 returns stable, complete active low-stock pages with global pagination totals', async () => {
    const expectedIds = [...belowThresholdIds, boundaryId];
    for (let round = 0; round < 2; round += 1) {
      const ids: string[] = [];
      for (let page = 1; page <= 4; page += 1) {
        const body = await get<InventoryItemPage>(`/inventory?active=true&lowStock=true&page=${page}&size=20`);
        const pageIds = body.items.map((item) => item.ingredientId);
        expect(body.page).toEqual({ number: page, size: 20, totalItems: 52, totalPages: 3 });
        expect(pageIds).toEqual(expectedIds.slice((page - 1) * 20, page * 20));
        ids.push(...pageIds);
      }
      expect(ids).toEqual(expectedIds);
      expect(new Set(ids).size).toBe(52);
    }
  });

  it('A06 returns all active alerts globally and uses available stock at the inclusive threshold', async () => {
    const alerts = await get<LowStockAlertList>('/inventory/low-stock-alerts');
    const ids = alerts.items.map((item) => item.ingredientId);
    expect(ids).toEqual([...belowThresholdIds, boundaryId]);
    expect(ids).not.toContain(inactiveId);
    expect(ids).not.toContain(aboveThresholdId);
    expect(alerts.items[51]).toMatchObject({
      ingredientId: boundaryId, onHand: 12, reserved: 2, available: 10, lowStockThreshold: 10, lowStock: true,
    });

    const inactive = await get<InventoryItemPage>('/inventory?active=false&size=20');
    expect(inactive.items).toEqual([expect.objectContaining({ ingredientId: inactiveId, lowStock: false })]);
    const filtered = await get<InventoryItemPage>('/inventory?active=false&lowStock=true&size=20');
    expect(filtered.items).toEqual([]);
    expect(filtered.page.totalItems).toBe(0);
  });

  it('A06 restocking a qualifying ingredient updates the global alerts and every page without losing records', async () => {
    if (!app) throw new Error('Test API failed to start');
    const beforeIds = [...belowThresholdIds, boundaryId];
    const before = await get<LowStockAlertList>('/inventory/low-stock-alerts');
    expect(before.items.map((item) => item.ingredientId)).toEqual(beforeIds);
    const beforePage = await get<InventoryItemPage>('/inventory?active=true&lowStock=true&page=1&size=20');
    expect(beforePage.page.totalItems).toBe(52);

    const restockedId = belowThresholdIds[0];
    const adjustment = await call(app, manager, 'post', '/inventory/adjustments', {
      ingredientId: restockedId, quantityDelta: 2, reason: 'PURCHASE_RECEIVED',
    });
    expect(adjustment.status).toBe(201);
    expect(await get<InventoryItem>(`/ingredients/${restockedId}/stock`)).toMatchObject({
      ingredientId: restockedId, available: 11, lowStock: false,
    });

    const expectedIds = beforeIds.slice(1);
    const after = await get<LowStockAlertList>('/inventory/low-stock-alerts');
    expect(after.items.map((item) => item.ingredientId)).toEqual(expectedIds);

    const pageIds: string[] = [];
    for (let page = 1; page <= 4; page += 1) {
      const body = await get<InventoryItemPage>(`/inventory?active=true&lowStock=true&page=${page}&size=20`);
      expect(body.page).toEqual({ number: page, size: 20, totalItems: 51, totalPages: 3 });
      const ids = body.items.map((item) => item.ingredientId);
      expect(ids).toEqual(expectedIds.slice((page - 1) * 20, page * 20));
      pageIds.push(...ids);
    }
    expect(pageIds).toEqual(expectedIds);
    expect(new Set(pageIds).size).toBe(51);
    expect(pageIds).not.toContain(restockedId);
  });
});
