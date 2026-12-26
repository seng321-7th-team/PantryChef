import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AddressInfo } from 'node:net';
import { AuditService } from '../../src/audit/audit.service';
import { DatabaseService } from '../../src/database/database.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { RecipesService } from '../../src/catalog/recipes/recipes.service';
import { seedDemoData } from '../../src/seed/seed';
import {
  prepareFinalDemoData,
  prepareTomatoOpeningStock,
} from '../../src/seed/final-demo-seed';
import { startApi } from '../support/api-app';
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../support/test-database';

describeWithDatabase('Final demo seed through the real HTTP API', () => {
  jest.setTimeout(120_000);

  const password = 'final-demo-loader-integration-only';

  let database: TestDatabase;
  let app: NestExpressApplication;
  let base: string;

  beforeAll(async () => {
    database = await createTestDatabase('s4_demo_loader');

    const service = new DatabaseService(database.db);
    const audit = new AuditService();

    await seedDemoData(
      database.db,
      new InventoryService(service, audit),
      new RecipesService(service, audit),
      password,
    );

    app = await startApi(database.db);
    await app.listen(0, '127.0.0.1');

    const address = app.getHttpServer().address() as AddressInfo;
    base = `http://127.0.0.1:${address.port}/v1`;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    } else {
      await database?.destroy();
    }
  });

  async function snapshot() {
    const db = database.db;

    return {
      users: await db.selectFrom('users')
        .selectAll().orderBy('id').execute(),
      ingredients: await db.selectFrom('ingredients')
        .selectAll().orderBy('id').execute(),
      inventory: await db.selectFrom('inventory')
        .selectAll().orderBy('ingredient_id').execute(),
      movements: await db.selectFrom('stock_movements')
        .selectAll().orderBy('id').execute(),
    };
  }

  it('loads 53 fixture ingredients through the real Manager API and preserves them on rerun', async () => {
    const first = await prepareFinalDemoData(base, password);

    expect(first.lowStockIds).toHaveLength(51);

    expect(new Set([
      ...first.lowStockIds,
      first.sufficientStockId,
      first.inactiveLowStockId,
    ]).size).toBe(53);

    const before = await snapshot();

    expect(before.users).toHaveLength(4);
    expect(before.ingredients).toHaveLength(54);
    expect(before.inventory).toHaveLength(54);
    expect(before.movements).toHaveLength(52);

    const lowStock = await database.db
      .selectFrom('ingredients as i')
      .innerJoin('inventory as s', 's.ingredient_id', 'i.id')
      .select([
        'i.active',
        'i.low_stock_threshold',
        's.on_hand',
        's.reserved',
        's.available',
      ])
      .where('i.id', 'in', first.lowStockIds)
      .execute();

    expect(lowStock).toHaveLength(51);

    for (const row of lowStock) {
      expect(row.active).toBe(true);
      expect(Number(row.low_stock_threshold)).toBe(200);
      expect(Number(row.on_hand)).toBe(100);
      expect(Number(row.reserved)).toBe(0);
      expect(Number(row.available)).toBe(100);
    }

    const second = await prepareFinalDemoData(base, password);

    expect(second).toEqual(first);
    expect(await snapshot()).toEqual(before);

    // Simulate an existing fixture whose stock has changed.
    // Only this isolated integration schema is modified.
    await database.db
      .updateTable('inventory')
      .set({ on_hand: 75 })
      .where('ingredient_id', '=', first.lowStockIds[0])
      .execute();

    const changed = await snapshot();

    await expect(
      prepareFinalDemoData(base, password),
    ).rejects.toThrow('Fixture inventory conflict');

    expect(await snapshot()).toEqual(changed);
  });

  it('initializes Tomato stock and preserves it on rerun', async () => {
    const id = await prepareTomatoOpeningStock(base, password, 1000);
    const before = await snapshot();

    const stock = before.inventory.find(
      (row) => row.ingredient_id === id,
    );

    expect(Number(stock?.on_hand)).toBe(1000);
    expect(Number(stock?.reserved)).toBe(0);
    expect(Number(stock?.available)).toBe(1000);

    const movements = before.movements.filter(
      (row) => row.ingredient_id === id,
    );

    expect(movements).toHaveLength(1);
    expect(movements[0].reason).toBe('INITIAL_STOCK');
    expect(Number(movements[0].quantity)).toBe(1000);

    expect(
      await prepareTomatoOpeningStock(base, password, 1000),
    ).toBe(id);

    expect(await snapshot()).toEqual(before);

    await expect(
      prepareTomatoOpeningStock(base, password, 2000),
    ).rejects.toThrow('Tomato opening stock conflict');

    expect(await snapshot()).toEqual(before);
  });

  it('rejects invalid opening stock without changing data', async () => {
    const before = await snapshot();

    for (const quantity of [0, -1, 1.5, NaN, Infinity]) {
      await expect(
        prepareTomatoOpeningStock(base, password, quantity),
      ).rejects.toThrow('Opening stock must be a positive safe integer.');
    }

    expect(await snapshot()).toEqual(before);
  });

  it('rejects invalid Manager credentials without changing data', async () => {
    const before = await snapshot();

    await expect(
      prepareFinalDemoData(base, 'incorrect-loader-test-password'),
    ).rejects.toThrow('HTTP 401');

    expect(await snapshot()).toEqual(before);
  });
});
