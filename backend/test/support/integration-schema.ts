import { Kysely, PostgresDialect, sql, type KyselyConfig } from 'kysely';
import { Migrator } from 'kysely/migration';
import { Pool } from 'pg';
import type { Database } from '../../src/database/database.types';
import { withSchemaLock } from './schema-lock';
import { sourceMigrationProvider } from './source-migrations';

/**
 * The "own schema" pattern of test/integration/initial-schema.integration.spec.ts, for tests
 * that need the migrated schema: each test file creates pantrychef_it_<label>_<pid>_<time>,
 * points search_path at it, applies every migration there and drops only that schema at the
 * end. The Migrator run and the DROP SCHEMA hold withSchemaLock (schema-lock.ts), because test
 * files run in parallel. Skipped unless TEST_DATABASE_URL is set.
 */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const describeWithDatabase = TEST_DATABASE_URL ? describe : describe.skip;

/** A Kysely instance over its own pool whose connections see only `schema`. */
export function kyselyForSchema(
  schema: string,
  options: { maxConnections?: number; log?: KyselyConfig['log'] } = {},
): Kysely<Database> {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    max: options.maxConnections ?? 4,
    options: `-c search_path=${schema}`,
  });
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }), log: options.log });
}

export interface MigratedSchema {
  name: string;
  /** For test data and assertions. Destroyed by `drop()`. */
  db: Kysely<Database>;
  /** Drops the schema (and only it) and closes `db`. */
  drop(): Promise<void>;
}

/** Creates a schema of its own and applies every migration of src/database/migrations to it. */
export async function createMigratedSchema(label: string): Promise<MigratedSchema> {
  const name = `pantrychef_it_${label}_${process.pid}_${Date.now()}`;
  const db = kyselyForSchema(name);
  await sql`CREATE SCHEMA ${sql.id(name)}`.execute(db);
  const migrator = new Migrator({ db, provider: sourceMigrationProvider(), migrationTableSchema: name });
  const { error } = await withSchemaLock(db, () => migrator.migrateToLatest());
  if (error !== undefined) {
    throw error instanceof Error ? error : new Error(`Migration failed in ${name}`);
  }
  return {
    name,
    db,
    drop: async () => {
      await withSchemaLock(db, () => sql`DROP SCHEMA IF EXISTS ${sql.id(name)} CASCADE`.execute(db));
      await db.destroy();
    },
  };
}
