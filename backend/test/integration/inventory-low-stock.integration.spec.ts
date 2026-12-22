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

  async function prepareFixture(belowThresholdCount: number, mixedCase = false) {
    app = undefined;
    database = undefined;
    belowThresholdIds.length = 0;
    fixtureRun += 1;
    database = await createTestDatabase(`inventory_low_stock_${fixtureRun}`);
    const { db } = database;
    manager = { id: await insertUser(db, 'MANAGER'), role: 'MANAGER' };
    // Insert in reverse name order so insertion order cannot satisfy the pagination assertions.
    for (let index = belowThresholdCount; index >= 1; index -= 1) {
      const prefix = mixedCase && index % 2 === 0 ? 'low stock' : 'Low stock';
      belowThresholdIds.unshift(await insertIngredient(db, {
        name: `${prefix} ${String(index).padStart(2, '0')}`,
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
  }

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
    await prepareFixture(51);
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
    await prepareFixture(51);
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
    await prepareFixture(51);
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

  it('A06 splits exactly 51 qualifying records into 50 + 1 and reconciles 50 after restocking', async () => {
    await prepareFixture(49, true);
    if (!app || !database) throw new Error('Test API failed to start');
    // A second reservation-sensitive fixture qualifies only because available stock is below on-hand stock.
    const reservedId = await insertIngredient(database.db, {
      name: 'Reserved low', onHand: 12, reserved: 3, lowStockThreshold: 10,
    });
    const expectedIds = [...belowThresholdIds, reservedId, boundaryId];

    async function assertLowStockPages(expected: string[]) {
      const alerts = await get<LowStockAlertList>('/inventory/low-stock-alerts');
      expect(alerts.items.map((item) => item.ingredientId)).toEqual(expected);
      expect(alerts.items).toHaveLength(expected.length);
      expect(new Set(alerts.items.map((item) => item.ingredientId)).size).toBe(expected.length);
      expect(alerts.items.map((item) => item.ingredientId)).not.toContain(inactiveId);
      expect(alerts.items.map((item) => item.ingredientId)).not.toContain(aboveThresholdId);

      const totalPages = Math.ceil(expected.length / 50);
      const pages: string[] = [];
      // Always inspect the next empty page, including page 2 after restocking.
      for (let page = 1; page <= totalPages + 1; page += 1) {
        const body = await get<InventoryItemPage>(`/inventory?lowStock=true&page=${page}&size=50`);
        const ids = body.items.map((item) => item.ingredientId);
        expect(body.page).toEqual({ number: page, size: 50, totalItems: expected.length, totalPages });
        expect(ids).toEqual(expected.slice((page - 1) * 50, page * 50));
        pages.push(...ids);
      }
      expect(pages).toEqual(expected);
      expect(new Set(pages).size).toBe(expected.length);
      return alerts;
    }

    expect(expectedIds).toHaveLength(51);
    const before = await assertLowStockPages(expectedIds);
    expect(before.items.find((item) => item.ingredientId === boundaryId)).toMatchObject({
      onHand: 12, reserved: 2, available: 10, lowStockThreshold: 10, lowStock: true,
    });
    expect(before.items.find((item) => item.ingredientId === reservedId)).toMatchObject({
      onHand: 12, reserved: 3, available: 9, lowStockThreshold: 10, lowStock: true,
    });

    // Unfiltered pages include both controls and must still leave the global alert count unchanged.
    const all = [inactiveId, ...belowThresholdIds, reservedId, aboveThresholdId, boundaryId];
    for (let page = 1; page <= 2; page += 1) {
      const body = await get<InventoryItemPage>(`/inventory?page=${page}&size=50`);
      expect(body.page).toEqual({ number: page, size: 50, totalItems: 53, totalPages: 2 });
      expect(body.items.map((item) => item.ingredientId)).toEqual(all.slice((page - 1) * 50, page * 50));
    }
    expect((await get<LowStockAlertList>('/inventory/low-stock-alerts')).items.map((item) => item.ingredientId)).toEqual(expectedIds);

    const restockedId = belowThresholdIds[0];
    const adjustment = await call(app, manager, 'post', '/inventory/adjustments', {
      ingredientId: restockedId, quantityDelta: 2, reason: 'PURCHASE_RECEIVED',
    });
    expect(adjustment.status).toBe(201);
    expect(await get<InventoryItem>(`/ingredients/${restockedId}/stock`)).toMatchObject({
      ingredientId: restockedId, available: 11, lowStock: false,
    });

    const after = await assertLowStockPages(expectedIds.slice(1));
    expect(after.items).toHaveLength(50);
    expect(after.items.map((item) => item.ingredientId)).not.toContain(restockedId);
  });
});
