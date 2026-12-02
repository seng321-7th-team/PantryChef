import { Kysely, PostgresDialect, sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { Pool } from 'pg';
import type { Database } from '../../src/database/database.types';
import { sourceMigrationProvider } from './source-migrations';

/**
 * Helpers for tests that need a real PostgreSQL server (ADR-012: PostgreSQL 18).
 *
 * They run only when TEST_DATABASE_URL is set; otherwise `describeWithDatabase` skips them.
 * Each suite gets its own schema with all migrations applied, and `destroy()` drops only that
 * schema, so other objects in the database are never touched (same idea as
 * test/integration/initial-schema.integration.spec.ts).
 */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

export const describeWithDatabase = TEST_DATABASE_URL ? describe : describe.skip;

export interface TestDatabase {
  db: Kysely<Database>;
  /** Drops the suite's schema and closes the pool. */
  destroy(): Promise<void>;
}

/** Creates an empty schema named after `label`, applies every migration in it and returns Kysely bound to it. */
export async function createTestDatabase(label: string): Promise<TestDatabase> {
  if (TEST_DATABASE_URL === undefined) {
    throw new Error('TEST_DATABASE_URL is not set');
  }
  const schema = `pantrychef_it_${label}_${process.pid}_${Date.now()}`;
  const pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 4, options: `-c search_path=${schema}` });
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  await sql`CREATE SCHEMA ${sql.id(schema)}`.execute(db);

  // migrationTableSchema: without it Kysely sees the kysely_migration tables of any schema and
  // skips creating its own, so suites running at the same time break each other.
  const migrator = new Migrator({ db, provider: sourceMigrationProvider(), migrationTableSchema: schema });
  const { error } = await migrator.migrateToLatest();
  if (error !== undefined) {
    await sql`DROP SCHEMA IF EXISTS ${sql.id(schema)} CASCADE`.execute(db);
    await db.destroy();
    throw error instanceof Error ? error : new Error('Migration failed', { cause: error });
  }

  return {
    db,
    destroy: async () => {
      await sql`DROP SCHEMA IF EXISTS ${sql.id(schema)} CASCADE`.execute(db);
      await db.destroy();
    },
  };
}
