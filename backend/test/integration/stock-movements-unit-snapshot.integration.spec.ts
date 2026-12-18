import { Kysely, PostgresDialect, sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { Pool } from 'pg';
import type { Database, Unit } from '../../src/database/database.types';
import { withSchemaLock } from '../support/schema-lock';
import { sourceMigrationProvider } from '../support/source-migrations';

/**
 * The `stock_movements.unit_snapshot` migration (S4-31, #272) on a real PostgreSQL server: existing
 * movements get the unit of their ingredient, and NOT NULL and the unit CHECK hold afterwards. Down
 * and up again keep the rows.
 *
 * Skipped unless TEST_DATABASE_URL is set. Like the other migration tests it creates its own
 * schema, points search_path at it and removes only that schema at the end. Migrator calls and the
 * DROP SCHEMA run under withSchemaLock (test/support/schema-lock.ts).
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeWithDatabase = TEST_DATABASE_URL ? describe : describe.skip;

const PREVIOUS = '202612040640_order_items_line_no';
const UNIT_SNAPSHOT = '202612161400_stock_movements_unit_snapshot';

/** The PostgreSQL error a statement fails with; undefined if it succeeds. */
function errorOf(statement: Promise<unknown>): Promise<{ code?: string; constraint?: string; column?: string } | undefined> {
  return statement.then(
    () => undefined,
    (reason: unknown) => reason as { code?: string; constraint?: string; column?: string },
  );
}

describeWithDatabase('stock_movements.unit_snapshot migration on PostgreSQL', () => {
  jest.setTimeout(60_000);

  const schema = `pantrychef_it_unit_${process.pid}_${Date.now()}`;
  let pool: Pool;
  let db: Kysely<Database>;
  let migrator: Migrator;
  let userId: string;
  let flourId: string;
  let milkId: string;

  async function createIngredient(name: string, unit: Unit): Promise<string> {
    const { id } = await db
      .insertInto('ingredients')
      .values({ name, unit, low_stock_threshold: 0 })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db.insertInto('inventory').values({ ingredient_id: id }).execute();
    return id;
  }

  async function units(): Promise<Array<{ ingredient_id: string; quantity: string; unit_snapshot: string }>> {
    const { rows } = await sql<{ ingredient_id: string; quantity: string; unit_snapshot: string }>`
      SELECT ingredient_id, quantity, unit_snapshot FROM stock_movements ORDER BY quantity`.execute(db);
    return rows;
  }

  async function columnNullability(): Promise<string[]> {
    const { rows } = await sql<{ is_nullable: string }>`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_schema = ${schema} AND table_name = 'stock_movements' AND column_name = 'unit_snapshot'`.execute(db);
    return rows.map((row) => row.is_nullable);
  }

  function insertMovement(unit: string | null) {
    return sql`
      INSERT INTO stock_movements (ingredient_id, type, unit_snapshot, quantity, on_hand_after, reserved_after, reason, performed_by)
      VALUES (${flourId}, 'ADJUSTMENT', ${unit}, 1, 1, 0, 'OTHER', ${userId})`.execute(db);
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 2, options: `-c search_path=${schema}` });
    db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
    await sql`CREATE SCHEMA ${sql.id(schema)}`.execute(db);
    migrator = new Migrator({ db, provider: sourceMigrationProvider(), migrationTableSchema: schema });

    const { error } = await withSchemaLock(db, () => migrator.migrateTo(PREVIOUS));
    expect(error).toBeUndefined();
    ({ id: userId } = await db
      .insertInto('users')
      .values({ username: 'it.unit', full_name: 'Unit Manager', password_hash: 'x', role: 'MANAGER' })
      .returning('id')
      .executeTakeFirstOrThrow());
    flourId = await createIngredient('Flour', 'g');
    milkId = await createIngredient('Milk', 'ml');
    // Raw SQL: the Kysely types already include `unit_snapshot`, which the table does not have yet.
    for (const [ingredientId, quantity] of [[flourId, 10], [milkId, 20], [flourId, 30]] as const) {
      await sql`
        INSERT INTO stock_movements (ingredient_id, type, quantity, on_hand_after, reserved_after, reason, performed_by)
        VALUES (${ingredientId}, 'ADJUSTMENT', ${quantity}, 100, 0, 'OTHER', ${userId})`.execute(db);
    }
  });

  afterAll(async () => {
    // Removes only the schema this test created, whatever state a failed test left it in.
    await withSchemaLock(db, () => sql`DROP SCHEMA IF EXISTS ${sql.id(schema)} CASCADE`.execute(db));
    await db.destroy();
  });

  it('fills the existing movements with the unit of their ingredient', async () => {
    expect(await columnNullability()).toEqual([]);

    const { error, results } = await withSchemaLock(db, () => migrator.migrateTo(UNIT_SNAPSHOT));

    expect(error).toBeUndefined();
    expect(results?.at(-1)).toMatchObject({ migrationName: UNIT_SNAPSHOT, direction: 'Up', status: 'Success' });
    expect(await units()).toEqual([
      { ingredient_id: flourId, quantity: '10', unit_snapshot: 'g' },
      { ingredient_id: milkId, quantity: '20', unit_snapshot: 'ml' },
      { ingredient_id: flourId, quantity: '30', unit_snapshot: 'g' },
    ]);
  });

  it('rejects a movement without a unit (23502) or with an unknown one (23514)', async () => {
    expect(await columnNullability()).toEqual(['NO']);
    expect(await errorOf(insertMovement(null))).toMatchObject({ code: '23502', column: 'unit_snapshot' });
    expect(await errorOf(insertMovement('kg'))).toMatchObject({ code: '23514', constraint: 'ck_stock_movements_unit' });
  });

  it('down removes the column and keeps every row; up again fills it again', async () => {
    const down = await withSchemaLock(db, () => migrator.migrateDown());
    expect(down.error).toBeUndefined();
    expect(down.results?.map((result) => result.migrationName)).toEqual([UNIT_SNAPSHOT]);
    expect(await columnNullability()).toEqual([]);

    const up = await withSchemaLock(db, () => migrator.migrateTo(UNIT_SNAPSHOT));
    expect(up.error).toBeUndefined();
    expect((await units()).map((row) => row.unit_snapshot)).toEqual(['g', 'ml', 'g']);
  });
});
