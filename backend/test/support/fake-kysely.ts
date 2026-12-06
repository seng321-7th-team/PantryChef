import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type CompiledQuery,
  type DatabaseConnection,
  type Driver,
  type QueryResult,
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

/** Picks the rows a query returns from its compiled SQL and parameters. */
export type RowsFor = (query: CompiledQuery) => readonly unknown[];

class RowsDriver extends DummyDriver {
  constructor(private readonly rowsFor: RowsFor) {
    super();
  }

  override acquireConnection(): Promise<DatabaseConnection> {
    const { rowsFor } = this;
    return Promise.resolve({
      executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
        return Promise.resolve({ rows: rowsFor(query) as R[] });
      },
      streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
        throw new Error('streamQuery is not supported by the fake driver');
      },
    });
  }
}

/** A reachable database whose queries return the rows `rowsFor` chooses. */
export function kyselyReturning(rowsFor: RowsFor): Kysely<Database> {
  return kyselyWith(new RowsDriver(rowsFor));
}

class UnreachableDriver extends DummyDriver {
  override acquireConnection(): Promise<DatabaseConnection> {
    // Same shape as the error `pg` rejects with when nothing listens on the port.
    return Promise.reject(
      Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), { code: 'ECONNREFUSED' }),
    );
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
