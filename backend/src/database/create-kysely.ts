import { Logger } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import type { Database } from './database.types';

export const POOL_MAX_CONNECTIONS = 10;
export const CONNECTION_TIMEOUT_MS = 5000;

/**
 * Creates the application's single Kysely instance over a `pg` pool.
 * The pool connects lazily, so the API starts even while the database is down;
 * GET /v1/health then reports `database: DOWN`.
 */
export function createKysely(connectionString: string): Kysely<Database> {
  const pool = new Pool({
    connectionString,
    max: POOL_MAX_CONNECTIONS,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
  // An idle client that loses its connection emits 'error' on the pool; without a
  // listener Node would treat it as an uncaught exception and stop the process.
  const logger = new Logger('DatabasePool');
  pool.on('error', (error) => logger.error(`Idle database client error: ${error.message}`));

  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}
