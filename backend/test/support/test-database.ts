import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import type { Database } from '../../src/database/database.types';
import { sourceMigrationProvider } from './source-migrations';
import { testRunSchema } from './test-run';

/**
 * Helpers for tests that need a real PostgreSQL server (ADR-012: PostgreSQL 18).
 *
 * They run only when TEST_DATABASE_URL is set; otherwise `describeWithDatabase` skips them.
 * Each suite gets its own schema with all migrations applied, named after the test run
 * (global-setup.ts). global-teardown.ts drops this run's schemas after the last suite, so other
 * objects in the database are never touched and no schema disappears while another suite runs.
 */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

export const describeWithDatabase = TEST_DATABASE_URL ? describe : describe.skip;

export interface TestDatabase {
  db: Kysely<Database>;
  /** Closes the pool. The schema itself is dropped by global-teardown.ts. */
  destroy(): Promise<void>;
}

/** Creates an empty schema named after `label`, applies every migration in it and returns Kysely bound to it. */
export async function createTestDatabase(label: string): Promise<TestDatabase> {
  if (TEST_DATABASE_URL === undefined) {
    throw new Error('TEST_DATABASE_URL is not set');
  }
  const run = process.env.PANTRYCHEF_TEST_RUN;
  if (run === undefined) {
    throw new Error('PANTRYCHEF_TEST_RUN is not set; run the tests through Jest (test/support/global-setup.ts)');
  }
  const schema = testRunSchema(run, label);
  const pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 4, options: `-c search_path=${schema}` });
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  const destroy = () => db.destroy();

  // The `up()` functions run directly, in name order, in one transaction. The Kysely Migrator is
  // not used here: it reads the table list of the whole database, which can fail while a schema
  // is being dropped. The Migrator itself is tested in initial-schema.integration.spec.ts.
  try {
    await sql`CREATE SCHEMA ${sql.id(schema)}`.execute(db);
    const migrations = await sourceMigrationProvider().getMigrations();
    await db.transaction().execute(async (tx) => {
      for (const name of Object.keys(migrations).sort()) {
        await migrations[name].up(tx);
      }
    });
  } catch (error) {
    await destroy();
    throw error;
  }

  return { db, destroy };
}
