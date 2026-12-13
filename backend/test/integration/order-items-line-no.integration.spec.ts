import { Kysely, PostgresDialect, sql } from 'kysely';
import { Migrator, NO_MIGRATIONS } from 'kysely/migration';
import { Pool } from 'pg';
import type { Database } from '../../src/database/database.types';
import { withSchemaLock } from '../support/schema-lock';
import { sourceMigrationProvider } from '../support/source-migrations';

/**
 * The `order_items.line_no` migration (S3-16, #145) on a real PostgreSQL server: existing rows are
 * numbered 1..n per order in `id` order, and NOT NULL, UNIQUE (order_id, line_no) and
 * CHECK (line_no >= 1) hold afterwards. Down and up again keep the rows.
 *
 * Skipped unless TEST_DATABASE_URL is set. Like the other migration tests it creates its own
 * schema, points search_path at it and removes only that schema at the end. Migrator calls and the
 * DROP SCHEMA run under withSchemaLock (test/support/schema-lock.ts).
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeWithDatabase = TEST_DATABASE_URL ? describe : describe.skip;

const INITIAL = '202612011200_initial_schema';
const PREVIOUS = '202612031730_ingredient_name_and_initial_stock_indexes';
const LINE_NO = '202612040640_order_items_line_no';
const CONSTRAINTS = ['ck_order_items_line_no', 'uq_order_items_order_id_line_no'];

/** Item ids in the order the rows are inserted; `line_no` must follow the id order instead. */
const FIRST_ORDER_ITEMS = [
  '00000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
];
const SECOND_ORDER_ITEMS = ['00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000004'];

/** Expects a statement to fail with a PostgreSQL error code and, for constraints, its name. */
async function expectRejected(
  statement: Promise<unknown>,
  code: string,
  details: { constraint?: string; column?: string } = {},
): Promise<void> {
  const error = await statement.then(
    () => undefined,
    (reason: unknown) => reason as { code?: string; constraint?: string; column?: string },
  );
  expect(error).toBeDefined();
  expect(error?.code).toBe(code);
  if (details.constraint !== undefined) {
    expect(error?.constraint).toBe(details.constraint);
  }
  if (details.column !== undefined) {
    expect(error?.column).toBe(details.column);
  }
}

describeWithDatabase('order_items.line_no migration on PostgreSQL', () => {
  jest.setTimeout(60_000);

  const schema = `pantrychef_it_line_no_${process.pid}_${Date.now()}`;
  let pool: Pool;
  let db: Kysely<Database>;
  let migrator: Migrator;
  let firstOrderId: string;
  let secondOrderId: string;
  let menuItemId: string;

  async function lineNumbers(): Promise<Array<{ id: string; order_id: string; line_no: number }>> {
    const { rows } = await sql<{ id: string; order_id: string; line_no: number }>`
      SELECT id, order_id, line_no FROM order_items ORDER BY id`.execute(db);
    return rows;
  }

  function expectedLineNumbers() {
    return [
      { id: '00000000-0000-4000-8000-000000000001', order_id: firstOrderId, line_no: 1 },
      { id: '00000000-0000-4000-8000-000000000002', order_id: firstOrderId, line_no: 2 },
      { id: '00000000-0000-4000-8000-000000000003', order_id: firstOrderId, line_no: 3 },
      { id: '00000000-0000-4000-8000-000000000004', order_id: secondOrderId, line_no: 1 },
      { id: '00000000-0000-4000-8000-000000000005', order_id: secondOrderId, line_no: 2 },
    ];
  }

  async function lineNoColumn(): Promise<Array<{ data_type: string; is_nullable: string }>> {
    const { rows } = await sql<{ data_type: string; is_nullable: string }>`
      SELECT data_type, is_nullable FROM information_schema.columns
      WHERE table_schema = ${schema} AND table_name = 'order_items' AND column_name = 'line_no'`.execute(db);
    return rows;
  }

  async function lineNoConstraints(): Promise<Array<{ conname: string; contype: string }>> {
    const { rows } = await sql<{ conname: string; contype: string }>`
      SELECT c.conname, c.contype FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = ${schema} AND c.conname IN (${sql.join(CONSTRAINTS)})
      ORDER BY c.conname`.execute(db);
    return rows;
  }

  async function itemCount(): Promise<number> {
    const { rows } = await sql<{ count: string }>`SELECT count(*) AS count FROM order_items`.execute(db);
    return Number(rows[0].count);
  }

  /** Raw SQL: the Kysely types already include `line_no`, which the table does not have yet. */
  async function insertItemWithoutLineNo(id: string, orderId: string): Promise<void> {
    await sql`
      INSERT INTO order_items (id, order_id, menu_item_id, recipe_version, menu_item_name_snapshot, quantity, unit_price)
      VALUES (${id}, ${orderId}, ${menuItemId}, 1, 'Soup', 1, 10.00)`.execute(db);
  }

  function insertItem(orderId: string, lineNo: number | null) {
    return sql`
      INSERT INTO order_items (order_id, menu_item_id, recipe_version, menu_item_name_snapshot, quantity, unit_price, line_no)
      VALUES (${orderId}, ${menuItemId}, 1, 'Soup', 1, 10.00, ${lineNo})`.execute(db);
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

  it('applies the migrations before line_no and stores two orders with items', async () => {
    const { error } = await withSchemaLock(db, () => migrator.migrateTo(PREVIOUS));
    expect(error).toBeUndefined();

    const { id: userId } = await db
      .insertInto('users')
      .values({ username: 'it.line.no', full_name: 'Line Number Waiter', password_hash: 'x', role: 'WAITER' })
      .returning('id')
      .executeTakeFirstOrThrow();
    ({ id: menuItemId } = await db
      .insertInto('menu_items')
      .values({ name: 'Soup', price: '10.00' })
      .returning('id')
      .executeTakeFirstOrThrow());
    await db
      .insertInto('recipes')
      .values({ menu_item_id: menuItemId, version: 1, is_current: true, updated_by: userId })
      .execute();
    for (const target of ['first', 'second'] as const) {
      const { id } = await db
        .insertInto('orders')
        .values({ status: 'PENDING', total_price: '10.00', created_by: userId })
        .returning('id')
        .executeTakeFirstOrThrow();
      if (target === 'first') {
        firstOrderId = id;
      } else {
        secondOrderId = id;
      }
    }
    for (const id of FIRST_ORDER_ITEMS) {
      await insertItemWithoutLineNo(id, firstOrderId);
    }
    for (const id of SECOND_ORDER_ITEMS) {
      await insertItemWithoutLineNo(id, secondOrderId);
    }

    expect(await itemCount()).toBe(5);
    expect(await lineNoColumn()).toEqual([]);
  });

  it('numbers the existing items 1..n in id order, separately for each order', async () => {
    const { error, results } = await withSchemaLock(db, () => migrator.migrateTo(LINE_NO));

    expect(error).toBeUndefined();
    expect(results?.map((result) => [result.migrationName, result.direction, result.status])).toEqual([
      [LINE_NO, 'Up', 'Success'],
    ]);
    expect(await lineNumbers()).toEqual(expectedLineNumbers());
  });

  it('makes line_no a NOT NULL smallint with the UNIQUE and CHECK constraints', async () => {
    expect(await lineNoColumn()).toEqual([{ data_type: 'smallint', is_nullable: 'NO' }]);
    expect(await lineNoConstraints()).toEqual([
      { conname: 'ck_order_items_line_no', contype: 'c' },
      { conname: 'uq_order_items_order_id_line_no', contype: 'u' },
    ]);
  });

  it('rejects a missing line_no (23502)', async () => {
    await expectRejected(insertItem(firstOrderId, null), '23502', { column: 'line_no' });
  });

  it('rejects a line_no that the order already uses (23505), but allows it in another order', async () => {
    await expectRejected(insertItem(firstOrderId, 2), '23505', { constraint: 'uq_order_items_order_id_line_no' });
    await expect(insertItem(secondOrderId, 3)).resolves.toBeDefined();
  });

  it('rejects line_no 0 and below (23514)', async () => {
    await expectRejected(insertItem(firstOrderId, 0), '23514', { constraint: 'ck_order_items_line_no' });
    await expectRejected(insertItem(firstOrderId, -1), '23514', { constraint: 'ck_order_items_line_no' });
  });

  it('down removes the constraints and the column and keeps every row', async () => {
    // Test data only: removes the row the previous test added, so the numbering below is the same as after the first up.
    await sql`DELETE FROM order_items WHERE order_id = ${secondOrderId} AND line_no = 3`.execute(db);

    const { error, results } = await withSchemaLock(db, () => migrator.migrateDown());

    expect(error).toBeUndefined();
    expect(results?.map((result) => [result.migrationName, result.direction, result.status])).toEqual([
      [LINE_NO, 'Down', 'Success'],
    ]);
    expect(await lineNoColumn()).toEqual([]);
    expect(await lineNoConstraints()).toEqual([]);
    expect(await itemCount()).toBe(5);
  });

  it('up again gives the same numbers', async () => {
    const { error, results } = await withSchemaLock(db, () => migrator.migrateTo(LINE_NO));

    expect(error).toBeUndefined();
    expect(results?.map((result) => [result.migrationName, result.status])).toEqual([[LINE_NO, 'Success']]);
    expect(await lineNumbers()).toEqual(expectedLineNumbers());
    expect(await lineNoColumn()).toEqual([{ data_type: 'smallint', is_nullable: 'NO' }]);
    expect((await lineNoConstraints()).map((row) => row.conname)).toEqual(CONSTRAINTS);
  });

  it('migrates every migration down and removes every table', async () => {
    const { error, results } = await withSchemaLock(db, () => migrator.migrateTo(NO_MIGRATIONS));

    expect(error).toBeUndefined();
    expect(results?.map((result) => [result.migrationName, result.direction, result.status])).toEqual([
      [LINE_NO, 'Down', 'Success'],
      [PREVIOUS, 'Down', 'Success'],
      [INITIAL, 'Down', 'Success'],
    ]);
    const { rows } = await sql<{ count: string }>`
      SELECT count(*) AS count FROM information_schema.tables
      WHERE table_schema = ${schema} AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'kysely_migration%'`.execute(db);
    expect(rows[0].count).toBe('0');
  });
});
