import { Kysely, PostgresDialect, sql } from 'kysely';
import { Migrator, NO_MIGRATIONS } from 'kysely/migration';
import { Pool } from 'pg';
import type { Database } from '../../src/database/database.types';
import { withSchemaLock } from '../support/schema-lock';
import { sourceMigrationProvider } from '../support/source-migrations';

/**
 * Runs the initial migration up and down on a real PostgreSQL server (ADR-012: PostgreSQL 18).
 *
 * Skipped unless TEST_DATABASE_URL is set. The test never touches existing objects: it creates
 * its own schema (pantrychef_it_<pid>_<time>), points search_path at it, and removes only that
 * schema at the end. So an empty CI database and a developer database both work. Migrator calls
 * and the DROP SCHEMA run under withSchemaLock (test/support/schema-lock.ts), because test files
 * run in parallel.
 *
 *   TEST_DATABASE_URL=postgresql://user:password@localhost:5432/pantrychef_test npm test -- integration
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeWithDatabase = TEST_DATABASE_URL ? describe : describe.skip;

const TABLES = [
  'audit_logs',
  'idempotency_records',
  'ingredients',
  'inventory',
  'menu_items',
  'order_items',
  'order_status_history',
  'orders',
  'recipe_lines',
  'recipes',
  'reservations',
  'stock_movements',
  'user_permissions',
  'users',
];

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

describeWithDatabase('initial schema migration on PostgreSQL', () => {
  jest.setTimeout(60_000);

  const schema = `pantrychef_it_${process.pid}_${Date.now()}`;
  let pool: Pool;
  let db: Kysely<Database>;
  let migrator: Migrator;

  async function tablesInSchema(): Promise<string[]> {
    const { rows } = await sql<{ table_name: string }>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = ${schema} AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'kysely_migration%'
      ORDER BY table_name`.execute(db);
    return rows.map((row) => row.table_name);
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

  it('starts from an empty schema', async () => {
    expect(await tablesInSchema()).toEqual([]);
  });

  // Only the initial migration: later migrations change these counts and have their own
  // integration tests (for example ingredient-name-and-initial-stock.integration.spec.ts).
  it('applies the initial migration', async () => {
    const { error, results } = await withSchemaLock(db, () => migrator.migrateTo('202612011200_initial_schema'));

    expect(error).toBeUndefined();
    expect(results?.map((result) => [result.migrationName, result.status])).toEqual([
      ['202612011200_initial_schema', 'Success'],
    ]);
    expect(await tablesInSchema()).toEqual(TABLES);
  });

  it('creates the 83 constraints and 36 indexes of database-schema.md §10', async () => {
    const constraints = await sql<{ count: string }>`
      SELECT count(*) AS count FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = ${schema} AND c.contype IN ('p', 'u', 'f', 'c')
        AND c.conrelid::regclass::text NOT LIKE 'kysely_migration%'`.execute(db);
    const indexes = await sql<{ count: string }>`
      SELECT count(*) AS count FROM pg_indexes
      WHERE schemaname = ${schema} AND tablename NOT LIKE 'kysely_migration%'`.execute(db);

    expect(constraints.rows[0].count).toBe('83');
    expect(indexes.rows[0].count).toBe('36');
  });

  it('makes every one of the 20 foreign keys ON DELETE RESTRICT (ADR-008)', async () => {
    const { rows } = await sql<{ conname: string; confdeltype: string }>`
      SELECT c.conname, c.confdeltype FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = ${schema} AND c.contype = 'f'`.execute(db);

    expect(rows).toHaveLength(20);
    expect(rows.filter((row) => row.confdeltype !== 'r')).toEqual([]);
  });

  describe('critical constraints', () => {
    let userId: string;
    let ingredientId: string;
    let menuItemId: string;

    beforeAll(async () => {
      ({ id: userId } = await db
        .insertInto('users')
        .values({ username: 'it.manager', full_name: 'Integration Manager', password_hash: 'x', role: 'MANAGER' })
        .returning('id')
        .executeTakeFirstOrThrow());
      ({ id: ingredientId } = await db
        .insertInto('ingredients')
        .values({ name: 'Integration flour', unit: 'g', low_stock_threshold: 100 })
        .returning('id')
        .executeTakeFirstOrThrow());
      await db.insertInto('inventory').values({ ingredient_id: ingredientId }).execute();
      ({ id: menuItemId } = await db
        .insertInto('menu_items')
        .values({ name: 'Integration pizza', price: '12.50' })
        .returning('id')
        .executeTakeFirstOrThrow());
    });

    it('computes inventory.available and returns numeric as a string', async () => {
      const row = await db
        .updateTable('inventory')
        .set({ on_hand: 500, reserved: 120 })
        .where('ingredient_id', '=', ingredientId)
        .returning(['on_hand', 'reserved', 'available'])
        .executeTakeFirstOrThrow();

      expect(row).toEqual({ on_hand: '500', reserved: '120', available: '380' });
    });

    it('rejects writing inventory.available directly', async () => {
      await expectRejected(
        sql`UPDATE inventory SET available = 1 WHERE ingredient_id = ${ingredientId}`.execute(db),
        '428C9',
      );
    });

    it('rejects negative available stock (ck_inventory_on_hand)', async () => {
      await expectRejected(
        db.updateTable('inventory').set({ reserved: 501 }).where('ingredient_id', '=', ingredientId).execute(),
        '23514',
        'ck_inventory_on_hand',
      );
    });

    it('rejects negative reserved stock (ck_inventory_reserved)', async () => {
      await expectRejected(
        db.updateTable('inventory').set({ reserved: -1 }).where('ingredient_id', '=', ingredientId).execute(),
        '23514',
        'ck_inventory_reserved',
      );
    });

    it('allows only one current recipe version per menu item (uq_recipes_one_current)', async () => {
      await db
        .insertInto('recipes')
        .values({ menu_item_id: menuItemId, version: 1, is_current: true, updated_by: userId })
        .execute();
      await db
        .insertInto('recipes')
        .values({ menu_item_id: menuItemId, version: 2, is_current: false, updated_by: userId })
        .execute();

      await expectRejected(
        db
          .insertInto('recipes')
          .values({ menu_item_id: menuItemId, version: 3, is_current: true, updated_by: userId })
          .execute(),
        '23505',
        'uq_recipes_one_current',
      );
    });

    it('requires a valid reason on ADJUSTMENT movements (ck_stock_movements_reason)', async () => {
      const adjustment = {
        ingredient_id: ingredientId,
        type: 'ADJUSTMENT' as const,
        quantity: 500,
        on_hand_after: 500,
        reserved_after: 120,
        performed_by: userId,
      };

      await expectRejected(
        db.insertInto('stock_movements').values({ ...adjustment, reason: null }).execute(),
        '23514',
        'ck_stock_movements_reason',
      );
      await expectRejected(
        sql`INSERT INTO stock_movements (ingredient_id, type, quantity, on_hand_after, reserved_after, reason, performed_by)
            VALUES (${ingredientId}, 'ADJUSTMENT', 500, 500, 120, 'BROKEN_REASON', ${userId})`.execute(db),
        '23514',
        'ck_stock_movements_reason',
      );
      await expect(
        db.insertInto('stock_movements').values({ ...adjustment, reason: 'INITIAL_STOCK' }).execute(),
      ).resolves.toBeDefined();
    });

    it('rejects deleting a referenced row (ON DELETE RESTRICT)', async () => {
      // 23001 restrict_violation is raised only by ON DELETE RESTRICT; NO ACTION would give 23503.
      await expectRejected(db.deleteFrom('users').where('id', '=', userId).execute(), '23001');
    });
  });

  it('migrates every migration down and removes every table', async () => {
    const { error, results } = await withSchemaLock(db, () => migrator.migrateTo(NO_MIGRATIONS));

    expect(error).toBeUndefined();
    expect(results?.every((result) => result.direction === 'Down' && result.status === 'Success')).toBe(true);
    expect(results?.at(-1)?.migrationName).toBe('202612011200_initial_schema');
    expect(await tablesInSchema()).toEqual([]);
  });
});
