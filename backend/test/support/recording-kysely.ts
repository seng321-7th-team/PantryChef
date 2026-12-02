import { DummyDriver, type CompiledQuery, type DatabaseConnection, type Kysely, type QueryResult } from 'kysely';
import type { Database } from '../../src/database/database.types';
import { kyselyWith } from './fake-kysely';

/**
 * Kysely that records every query it is asked to run and answers each one with `rows`.
 * For unit tests that check the SQL and bind values a service sends, without a database.
 */
export interface RecordingKysely {
  db: Kysely<Database>;
  queries: CompiledQuery[];
}

class RecordingConnection implements DatabaseConnection {
  constructor(
    private readonly queries: CompiledQuery[],
    private readonly rows: readonly unknown[],
  ) {}

  executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
    this.queries.push(query);
    return Promise.resolve({ rows: [...this.rows] as R[] });
  }

  streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
    throw new Error('streamQuery is not supported in RecordingKysely');
  }
}

class RecordingDriver extends DummyDriver {
  constructor(private readonly connection: RecordingConnection) {
    super();
  }

  override acquireConnection(): Promise<DatabaseConnection> {
    return Promise.resolve(this.connection);
  }
}

export function recordingKysely(rows: readonly unknown[] = []): RecordingKysely {
  const queries: CompiledQuery[] = [];
  const db = kyselyWith(new RecordingDriver(new RecordingConnection(queries, rows)));
  return { db, queries };
}
