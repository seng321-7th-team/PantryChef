import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type DatabaseConnection,
  type Driver,
} from 'kysely';
import type { Database } from '../../src/database/database.types';

/** Kysely over a driver chosen by the test; never opens a network connection. */
export function kyselyWith(driver: Driver): Kysely<Database> {
  return new Kysely<Database>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (db) => new PostgresIntrospector(db),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
}

/** Every query succeeds with no rows, like a reachable database. */
export function reachableKysely(): Kysely<Database> {
  return kyselyWith(new DummyDriver());
}

class UnreachableDriver extends DummyDriver {
  override acquireConnection(): Promise<DatabaseConnection> {
    return Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:5432'));
  }
}

/** Every query fails as if PostgreSQL were down. */
export function unreachableKysely(): Kysely<Database> {
  return kyselyWith(new UnreachableDriver());
}

class HangingDriver extends DummyDriver {
  override acquireConnection(): Promise<DatabaseConnection> {
    return new Promise<DatabaseConnection>(() => undefined);
  }
}

/** Every query waits forever, as with a blocked network. */
export function hangingKysely(): Kysely<Database> {
  return kyselyWith(new HangingDriver());
}
