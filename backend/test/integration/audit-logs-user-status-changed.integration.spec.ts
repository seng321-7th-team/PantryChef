import { randomUUID } from 'node:crypto';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { Pool } from 'pg';
import type { AuditAction, Database } from '../../src/database/database.types';
import { withSchemaLock } from '../support/schema-lock';
import { sourceMigrationProvider } from '../support/source-migrations';

/**
 * The `USER_STATUS_CHANGED` migration (S4-16, #283) on a real PostgreSQL server: it runs on empty
 * tables and on tables that already hold users, permissions and an audit entry of every earlier
 * action; afterwards `USER_STATUS_CHANGED` is accepted and an unknown action is still rejected.
 * Down fails, and changes nothing, while a `USER_STATUS_CHANGED` entry exists.
 *
 * Skipped unless TEST_DATABASE_URL is set. Like the other migration tests it creates its own
 * schema, points search_path at it and removes only that schema at the end. Migrator calls and the
 * DROP SCHEMA run under withSchemaLock (test/support/schema-lock.ts).
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeWithDatabase = TEST_DATABASE_URL ? describe : describe.skip;

const PREVIOUS = '202612040640_order_items_line_no';
const USER_STATUS = '202612161300_audit_logs_user_status_changed';

/** Every action the initial schema allows, so each kind of existing row is present before up(). */
const EARLIER_ACTIONS: ReadonlyArray<{ action: AuditAction; entityType: 'ORDER' | 'INGREDIENT' | 'MENU_ITEM' | 'USER' }> = [
  { action: 'ORDER_CANCELLED', entityType: 'ORDER' },
  { action: 'ORDER_LATE_CANCELLED', entityType: 'ORDER' },
  { action: 'STOCK_ADJUSTED', entityType: 'INGREDIENT' },
  { action: 'RECIPE_UPDATED', entityType: 'MENU_ITEM' },
  { action: 'USER_PERMISSIONS_CHANGED', entityType: 'USER' },
  { action: 'INGREDIENT_DEACTIVATED', entityType: 'INGREDIENT' },
  { action: 'INGREDIENT_REACTIVATED', entityType: 'INGREDIENT' },
];

describeWithDatabase('audit_logs USER_STATUS_CHANGED migration on PostgreSQL', () => {
  jest.setTimeout(60_000);

  const schema = `pantrychef_it_user_status_${process.pid}_${Date.now()}`;
  let pool: Pool;
  let db: Kysely<Database>;
  let migrator: Migrator;
  let managerId: string;
  let waiterId: string;

  /** Raw SQL, so the statement is not limited by the Kysely `AuditAction` type. */
  function insertEntry(action: string, entityType = 'USER') {
    return sql`
      INSERT INTO audit_logs (action, actor_id, entity_type, entity_id, details)
      VALUES (${action}, ${managerId}, ${entityType}, ${waiterId}, ${JSON.stringify({ source: 'migration test' })}::jsonb)`.execute(db);
  }

  async function actionsInTable(): Promise<string[]> {
    const { rows } = await sql<{ action: string }>`SELECT action FROM audit_logs ORDER BY action`.execute(db);
    return rows.map((row) => row.action);
  }

  async function checkDefinition(): Promise<string> {
    const { rows } = await sql<{ definition: string }>`
      SELECT pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = ${schema} AND c.conname = 'ck_audit_logs_action'`.execute(db);
    expect(rows).toHaveLength(1);
    return rows[0].definition;
  }

  async function expectCheckViolation(statement: Promise<unknown>): Promise<void> {
    const error = await statement.then(
      () => undefined,
      (reason: unknown) => reason as { code?: string; constraint?: string },
    );
    expect(error).toMatchObject({ code: '23514', constraint: 'ck_audit_logs_action' });
  }

  async function migrateTo(name: string) {
    return withSchemaLock(db, () => migrator.migrateTo(name));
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

  it('runs up and down on an empty schema', async () => {
    expect((await migrateTo(PREVIOUS)).error).toBeUndefined();
    expect(await checkDefinition()).not.toContain('USER_STATUS_CHANGED');

    const up = await migrateTo(USER_STATUS);
    expect(up.error).toBeUndefined();
    expect(up.results?.map((result) => [result.migrationName, result.direction, result.status])).toEqual([
      [USER_STATUS, 'Up', 'Success'],
    ]);
    expect(await checkDefinition()).toContain('USER_STATUS_CHANGED');

    const down = await withSchemaLock(db, () => migrator.migrateDown());
    expect(down.error).toBeUndefined();
    expect(await checkDefinition()).not.toContain('USER_STATUS_CHANGED');
  });

  it('before the migration, USER_STATUS_CHANGED is rejected', async () => {
    managerId = (
      await db
        .insertInto('users')
        .values({ username: 'it.status.manager', full_name: 'Status Manager', password_hash: 'x', role: 'MANAGER' })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    waiterId = (
      await db
        .insertInto('users')
        .values({ username: 'it.status.waiter', full_name: 'Status Waiter', password_hash: 'x', role: 'WAITER' })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    await db.insertInto('user_permissions').values({ user_id: waiterId, permission: 'ORDER_LATE_CANCEL' }).execute();

    await expectCheckViolation(insertEntry('USER_STATUS_CHANGED'));
  });

  it('runs up on a schema with users, permissions and an entry of every earlier action, and keeps every row', async () => {
    for (const { action, entityType } of EARLIER_ACTIONS) {
      if (action === 'ORDER_LATE_CANCELLED') {
        await sql`
          INSERT INTO audit_logs (action, actor_id, entity_type, entity_id, previous_status, reason)
          VALUES (${action}, ${managerId}, ${entityType}, ${randomUUID()}, 'PREPARING', 'Customer left')`.execute(db);
      } else {
        await insertEntry(action, entityType);
      }
    }
    const before = await actionsInTable();

    const { error, results } = await migrateTo(USER_STATUS);

    expect(error).toBeUndefined();
    expect(results?.map((result) => [result.migrationName, result.direction, result.status])).toEqual([
      [USER_STATUS, 'Up', 'Success'],
    ]);
    expect(await actionsInTable()).toEqual(before);
    expect(before).toHaveLength(EARLIER_ACTIONS.length);
    const permissions = await db.selectFrom('user_permissions').selectAll().execute();
    expect(permissions).toEqual([{ user_id: waiterId, permission: 'ORDER_LATE_CANCEL' }]);
  });

  it('accepts USER_STATUS_CHANGED after the migration and still rejects an unknown action', async () => {
    await expect(insertEntry('USER_STATUS_CHANGED')).resolves.toBeDefined();
    await expectCheckViolation(insertEntry('USER_DELETED'));
    expect(await actionsInTable()).toContain('USER_STATUS_CHANGED');
  });

  it('down fails, and changes nothing, while a USER_STATUS_CHANGED entry exists', async () => {
    const before = await checkDefinition();

    const { error, results } = await withSchemaLock(db, () => migrator.migrateDown());

    expect(error).toMatchObject({ code: '23514', constraint: 'ck_audit_logs_action' });
    expect(results?.map((result) => [result.migrationName, result.status])).toEqual([[USER_STATUS, 'Error']]);
    expect(await checkDefinition()).toBe(before);
    expect(await actionsInTable()).toContain('USER_STATUS_CHANGED');
  });

  it('down succeeds once no USER_STATUS_CHANGED entry exists, and up again restores the action', async () => {
    // Test data only: audit entries are never deleted by the application.
    await sql`DELETE FROM audit_logs WHERE action = 'USER_STATUS_CHANGED'`.execute(db);

    const down = await withSchemaLock(db, () => migrator.migrateDown());
    expect(down.error).toBeUndefined();
    await expectCheckViolation(insertEntry('USER_STATUS_CHANGED'));

    const up = await migrateTo(USER_STATUS);
    expect(up.error).toBeUndefined();
    await expect(insertEntry('USER_STATUS_CHANGED')).resolves.toBeDefined();
  });
});
