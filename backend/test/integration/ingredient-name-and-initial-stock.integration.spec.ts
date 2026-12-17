import { Kysely, PostgresDialect, sql } from 'kysely';
import { Migrator, NO_MIGRATIONS } from 'kysely/migration';
import { Pool } from 'pg';
import type { Database, StockAdjustmentReason } from '../../src/database/database.types';
import { withSchemaLock } from '../support/schema-lock';
import { sourceMigrationProvider } from '../support/source-migrations';

/**
 * The S3-15 follow-up migration (CR3-17, CR3-25b) on a real PostgreSQL server (ADR-012: PostgreSQL 18):
 * ingredient names unique regardless of letter case, and at most one INITIAL_STOCK movement per
 * ingredient.
 *
 * Skipped unless TEST_DATABASE_URL is set. Like initial-schema.integration.spec.ts, it creates its
 * own schema, points search_path at it and removes only that schema at the end. Migrator calls and
 * the DROP SCHEMA run under withSchemaLock (test/support/schema-lock.ts).
 *
 *   TEST_DATABASE_URL=postgresql://user:password@localhost:5432/pantrychef_test npm test -- integration
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeWithDatabase = TEST_DATABASE_URL ? describe : describe.skip;

const INITIAL = '202612011200_initial_schema';
const FOLLOW_UP = '202612031730_ingredient_name_and_initial_stock_indexes';
const NEW_INDEXES = ['uq_ingredients_name_lower', 'uq_stock_movements_one_initial_stock'];

/** Expects a statement to fail with a PostgreSQL error code and, for constraints, its name. */
async function expectRejected(statement: Promise<unknown>, code: string, constraint?: string): Promise<void> {
  const error = await statement.then(
    () => undefined,
    (reason: unknown) => reason as { code?: string; constraint?: string },
  );
  expect(error).toBeDefined();
  expect(error?.code).toBe(code);
  if (constraint !== undefined) {
    expect(error?.constraint).toBe(constraint);
  }
}

describeWithDatabase('ingredient name and INITIAL_STOCK indexes on PostgreSQL', () => {
  jest.setTimeout(60_000);

  const schema = `pantrychef_it_followup_${process.pid}_${Date.now()}`;
  let pool: Pool;
  let db: Kysely<Database>;
  let migrator: Migrator;
  let userId: string;

  /** The two indexes of this migration that exist, with their definitions (table names without the schema). */
  async function newIndexes(): Promise<Array<{ indexname: string; indexdef: string }>> {
    const { rows } = await sql<{ indexname: string; indexdef: string }>`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = ${schema} AND indexname IN (${sql.join(NEW_INDEXES)})
      ORDER BY indexname`.execute(db);
    return rows.map(({ indexname, indexdef }) => ({ indexname, indexdef: indexdef.replace(`${schema}.`, '') }));
  }

  async function hasExactNameConstraint(): Promise<boolean> {
    const { rows } = await sql<{ count: string }>`
      SELECT count(*) AS count FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = ${schema} AND c.conname = 'uq_ingredients_name' AND c.contype = 'u'`.execute(db);
    return rows[0].count === '1';
  }

  async function createIngredient(name: string, active = true): Promise<string> {
    const { id } = await db
      .insertInto('ingredients')
      .values({ name, unit: 'g', low_stock_threshold: 0, active })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db.insertInto('inventory').values({ ingredient_id: id }).execute();
    return id;
  }

  function insertIngredient(name: string, active = true) {
    return db.insertInto('ingredients').values({ name, unit: 'g', low_stock_threshold: 0, active }).execute();
  }

  /** Raw SQL: the Kysely types already include `unit_snapshot`, which the table does not have yet. */
  function insertAdjustment(ingredientId: string, reason: StockAdjustmentReason, quantity = 1000) {
    return sql`
      INSERT INTO stock_movements (ingredient_id, type, quantity, on_hand_after, reserved_after, reason, performed_by)
      VALUES (${ingredientId}, 'ADJUSTMENT', ${quantity}, 1000, 0, ${reason}, ${userId})`.execute(db);
  }

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 2, options: `-c search_path=${schema}` });
    db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
    await sql`CREATE SCHEMA ${sql.id(schema)}`.execute(db);
    migrator = new Migrator({ db, provider: sourceMigrationProvider(), migrationTableSchema: schema });
  });

  afterAll(async () => {
    // Removes only the schema this test created, whatever state a failed test left it in.
    await withSchemaLock(db, () => sql`DROP SCHEMA IF EXISTS ${sql.id(schema)} CASCADE`.execute(db));
    await db.destroy();
  });

  it('applies the initial migration and then this one', async () => {
    const { error, results } = await withSchemaLock(db, () => migrator.migrateTo(FOLLOW_UP));

    expect(error).toBeUndefined();
    expect(results?.map((result) => [result.migrationName, result.direction, result.status])).toEqual([
      [INITIAL, 'Up', 'Success'],
      [FOLLOW_UP, 'Up', 'Success'],
    ]);
    ({ id: userId } = await db
      .insertInto('users')
      .values({ username: 'it.followup', full_name: 'Follow-up Manager', password_hash: 'x', role: 'MANAGER' })
      .returning('id')
      .executeTakeFirstOrThrow());
  });

  it('replaces uq_ingredients_name with a unique index on lower(name) and adds the INITIAL_STOCK index', async () => {
    expect(await hasExactNameConstraint()).toBe(false);
    expect(await newIndexes()).toEqual([
      {
        indexname: 'uq_ingredients_name_lower',
        indexdef: 'CREATE UNIQUE INDEX uq_ingredients_name_lower ON ingredients USING btree (lower((name)::text))',
      },
      {
        indexname: 'uq_stock_movements_one_initial_stock',
        indexdef:
          'CREATE UNIQUE INDEX uq_stock_movements_one_initial_stock ON stock_movements ' +
          "USING btree (ingredient_id) WHERE (reason = 'INITIAL_STOCK'::text)",
      },
    ]);
  });

  describe('ingredient names (CR3-17)', () => {
    let tomatoId: string;

    beforeAll(async () => {
      tomatoId = await createIngredient('Tomato');
      await createIngredient('Basil', false);
    });

    it('rejects "tomato" when "Tomato" exists', async () => {
      await expectRejected(insertIngredient('tomato'), '23505', 'uq_ingredients_name_lower');
      await expectRejected(insertIngredient('Tomato'), '23505', 'uq_ingredients_name_lower');
    });

    it('rejects the name of an inactive ingredient, in any letter case', async () => {
      await expectRejected(insertIngredient('Basil'), '23505', 'uq_ingredients_name_lower');
      await expectRejected(insertIngredient('BASIL', false), '23505', 'uq_ingredients_name_lower');
    });

    it("allows changing only the letter case of an ingredient's own name", async () => {
      await db.updateTable('ingredients').set({ name: 'TOMATO' }).where('id', '=', tomatoId).execute();
      await db.updateTable('ingredients').set({ name: 'Tomato' }).where('id', '=', tomatoId).execute();

      const { name } = await db
        .selectFrom('ingredients')
        .select('name')
        .where('id', '=', tomatoId)
        .executeTakeFirstOrThrow();
      expect(name).toBe('Tomato');
    });

    it('rejects renaming another ingredient to an existing name in another letter case', async () => {
      const flourId = await createIngredient('Flour');

      await expectRejected(
        db.updateTable('ingredients').set({ name: 'TOMATO' }).where('id', '=', flourId).execute(),
        '23505',
        'uq_ingredients_name_lower',
      );
    });
  });

  describe('INITIAL_STOCK movements (CR3-25b)', () => {
    let firstId: string;
    let secondId: string;

    beforeAll(async () => {
      firstId = await createIngredient('Milk');
      secondId = await createIngredient('Sugar');
    });

    it('allows one INITIAL_STOCK movement for each of two ingredients', async () => {
      await expect(insertAdjustment(firstId, 'INITIAL_STOCK')).resolves.toBeDefined();
      await expect(insertAdjustment(secondId, 'INITIAL_STOCK')).resolves.toBeDefined();
    });

    it('rejects a second INITIAL_STOCK movement for the same ingredient', async () => {
      await expectRejected(insertAdjustment(firstId, 'INITIAL_STOCK', 500), '23505', 'uq_stock_movements_one_initial_stock');
    });

    it('allows several WASTE and PHYSICAL_COUNT_CORRECTION adjustments for the same ingredient', async () => {
      await insertAdjustment(firstId, 'WASTE', -10);
      await insertAdjustment(firstId, 'WASTE', -20);
      await insertAdjustment(firstId, 'PHYSICAL_COUNT_CORRECTION', 5);
      await insertAdjustment(firstId, 'PHYSICAL_COUNT_CORRECTION', -5);

      const rows = await db
        .selectFrom('stock_movements')
        .select('reason')
        .where('ingredient_id', '=', firstId)
        .execute();
      expect(rows.map((row) => row.reason).sort()).toEqual([
        'INITIAL_STOCK',
        'PHYSICAL_COUNT_CORRECTION',
        'PHYSICAL_COUNT_CORRECTION',
        'WASTE',
        'WASTE',
      ]);
    });
  });

  describe('down and up again', () => {
    it('down drops both indexes and restores uq_ingredients_name, keeping the rows', async () => {
      const { count: before } = await db
        .selectFrom('ingredients')
        .select((eb) => eb.fn.countAll<string>().as('count'))
        .executeTakeFirstOrThrow();

      const { error, results } = await withSchemaLock(db, () => migrator.migrateDown());

      expect(error).toBeUndefined();
      expect(results?.map((result) => [result.migrationName, result.direction, result.status])).toEqual([
        [FOLLOW_UP, 'Down', 'Success'],
      ]);
      expect(await newIndexes()).toEqual([]);
      expect(await hasExactNameConstraint()).toBe(true);
      const { count: after } = await db
        .selectFrom('ingredients')
        .select((eb) => eb.fn.countAll<string>().as('count'))
        .executeTakeFirstOrThrow();
      expect(after).toBe(before);
    });

    it('up fails on names that differ only in letter case and leaves the initial schema as it was', async () => {
      // Allowed by the exact-match constraint of the initial schema.
      await insertIngredient('Mint');
      await insertIngredient('MINT');

      const { error, results } = await withSchemaLock(db, () => migrator.migrateTo(FOLLOW_UP));

      expect((error as { code?: string } | undefined)?.code).toBe('23505');
      expect(results?.map((result) => [result.migrationName, result.status])).toEqual([[FOLLOW_UP, 'Error']]);
      expect(await hasExactNameConstraint()).toBe(true);
      expect(await newIndexes()).toEqual([]);

      // Test data only: removes the extra row so the next test can migrate up.
      await db.deleteFrom('ingredients').where('name', '=', 'MINT').execute();
    });

    it('up runs again on the existing rows, and both rules hold again', async () => {
      const { error, results } = await withSchemaLock(db, () => migrator.migrateTo(FOLLOW_UP));

      expect(error).toBeUndefined();
      expect(results?.map((result) => [result.migrationName, result.status])).toEqual([[FOLLOW_UP, 'Success']]);
      expect((await newIndexes()).map((index) => index.indexname)).toEqual(NEW_INDEXES);
      await expectRejected(insertIngredient('tomato'), '23505', 'uq_ingredients_name_lower');
      const { id: milkId } = await db
        .selectFrom('ingredients')
        .select('id')
        .where('name', '=', 'Milk')
        .executeTakeFirstOrThrow();
      await expectRejected(insertAdjustment(milkId, 'INITIAL_STOCK'), '23505', 'uq_stock_movements_one_initial_stock');
    });
  });

  it('migrates every migration down and removes every table', async () => {
    const { error, results } = await withSchemaLock(db, () => migrator.migrateTo(NO_MIGRATIONS));

    expect(error).toBeUndefined();
    expect(results?.map((result) => [result.migrationName, result.direction, result.status])).toEqual([
      [FOLLOW_UP, 'Down', 'Success'],
      [INITIAL, 'Down', 'Success'],
    ]);
    const { rows } = await sql<{ count: string }>`
      SELECT count(*) AS count FROM information_schema.tables
      WHERE table_schema = ${schema} AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'kysely_migration%'`.execute(db);
    expect(rows[0].count).toBe('0');
  });
});
