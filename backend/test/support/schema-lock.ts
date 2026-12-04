import { sql, type Kysely } from 'kysely';

/**
 * Database test files run in parallel, each in a schema of its own. The Kysely Migrator reads the
 * table list of the whole database before it takes its own lock, and that read fails with
 * `schema "pantrychef_it_..." does not exist` when another test file drops its schema at the same
 * moment.
 *
 * Every Migrator call and every DROP SCHEMA in a database test therefore runs inside
 * `withSchemaLock`, so the two never overlap. Tests that neither run the Migrator nor drop a schema
 * before the whole run ends do not need it.
 */
export const SCHEMA_LOCK_KEY = 1_346_589_524;

/**
 * Runs `work` while one connection of `db` holds the session advisory lock SCHEMA_LOCK_KEY.
 * `work` uses the other connections of the pool, so the pool needs at least two.
 */
export async function withSchemaLock<DB, T>(db: Kysely<DB>, work: () => Promise<T>): Promise<T> {
  return db.connection().execute(async (connection) => {
    await sql`SELECT pg_advisory_lock(${SCHEMA_LOCK_KEY}::bigint)`.execute(connection);
    try {
      return await work();
    } finally {
      await sql`SELECT pg_advisory_unlock(${SCHEMA_LOCK_KEY}::bigint)`.execute(connection);
    }
  });
}
