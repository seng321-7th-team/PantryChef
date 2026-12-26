import {
  createFinalLowStockFixture,
  FINAL_LOW_STOCK_COUNT,
} from '../support/final-low-stock-fixtures';
import { insertIngredient } from '../support/fixtures';
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../support/test-database';

describeWithDatabase('Final Sprint low-stock fixtures on PostgreSQL', () => {
  jest.setTimeout(60_000);

  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase('final_low_stock');
  });

  afterAll(async () => {
    await database?.destroy();
  });

  it('creates 51 distinct active low-stock ingredients', async () => {
    const fixture = await createFinalLowStockFixture(database.db);

    expect(fixture.lowStockIds).toHaveLength(FINAL_LOW_STOCK_COUNT);
    expect(new Set(fixture.lowStockIds).size).toBe(51);

    const rows = await database.db
      .selectFrom('ingredients as i')
      .innerJoin('inventory as s', 's.ingredient_id', 'i.id')
      .select(['i.active', 'i.low_stock_threshold', 's.available'])
      .where('i.id', 'in', fixture.lowStockIds)
      .execute();

    expect(rows).toHaveLength(51);

    for (const row of rows) {
      expect(row.active).toBe(true);
      expect(Number(row.available)).toBe(100);
      expect(Number(row.low_stock_threshold)).toBe(200);
      expect(Number(row.available)).toBeLessThan(
        Number(row.low_stock_threshold),
      );
    }
  });

  it('provides active sufficient-stock and inactive low-stock controls', async () => {
    const fixture = await createFinalLowStockFixture(database.db);

    const rows = await database.db
      .selectFrom('ingredients as i')
      .innerJoin('inventory as s', 's.ingredient_id', 'i.id')
      .select(['i.id', 'i.active', 'i.low_stock_threshold', 's.available'])
      .where('i.id', 'in', [
        fixture.sufficientStockId,
        fixture.inactiveLowStockId,
      ])
      .execute();

    expect(rows).toHaveLength(2);

    const sufficient = rows.find(
      (row) => row.id === fixture.sufficientStockId,
    );

    const inactive = rows.find(
      (row) => row.id === fixture.inactiveLowStockId,
    );

    expect(sufficient?.active).toBe(true);
    expect(Number(sufficient?.available)).toBe(500);

    expect(inactive?.active).toBe(false);
    expect(Number(inactive?.available)).toBe(0);
  });

  it('does not create duplicate records when rerun', async () => {
    const first = await createFinalLowStockFixture(database.db);
    const second = await createFinalLowStockFixture(database.db);

    expect(second).toEqual(first);

    const ingredients = await database.db
      .selectFrom('ingredients')
      .selectAll()
      .execute();

    const inventory = await database.db
      .selectFrom('inventory')
      .selectAll()
      .execute();

    expect(ingredients).toHaveLength(53);
    expect(inventory).toHaveLength(53);
  });

  it('preserves unrelated existing ingredient and inventory data', async () => {
    const id = await insertIngredient(database.db, {
      name: 'Unrelated Test Ingredient',
      onHand: 900,
      reserved: 100,
      lowStockThreshold: 50,
    });

    const before = await database.db
      .selectFrom('inventory')
      .selectAll()
      .where('ingredient_id', '=', id)
      .executeTakeFirstOrThrow();

    await createFinalLowStockFixture(database.db);

    const after = await database.db
      .selectFrom('inventory')
      .selectAll()
      .where('ingredient_id', '=', id)
      .executeTakeFirstOrThrow();

    expect(after).toEqual(before);
  });

  it('rejects conflicting fixture state without overwriting inventory', async () => {
    const isolated = await createTestDatabase('final_stock_conflict');

    try {
      const id = await insertIngredient(isolated.db, {
        name: 'S4 Fixture Low Stock 002',
        onHand: 777,
        lowStockThreshold: 200,
      });

      await expect(
        createFinalLowStockFixture(isolated.db),
      ).rejects.toThrow('Fixture state conflict');

      const stock = await isolated.db
        .selectFrom('inventory')
        .selectAll()
        .where('ingredient_id', '=', id)
        .executeTakeFirstOrThrow();

      expect(Number(stock.on_hand)).toBe(777);

      expect(
        await isolated.db.selectFrom('ingredients').selectAll().execute(),
      ).toHaveLength(1);

      expect(
        await isolated.db.selectFrom('inventory').selectAll().execute(),
      ).toHaveLength(1);
    } finally {
      await isolated.destroy();
    }
  });
});
