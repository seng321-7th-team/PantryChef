import type {
  CompiledQuery,
  DatabaseConnection,
  Driver,
  Kysely,
  QueryResult,
  TransactionSettings,
} from 'kysely';
import type { Database } from '../../src/database/database.types';
import { kyselyWith, type RowsFor } from './fake-kysely';

/** One transaction as the driver saw it: its settings and how it ended. */
export interface RecordedTransaction {
  settings: TransactionSettings;
  outcome?: 'commit' | 'rollback';
}

/**
 * A fake driver that records every query and every transaction (settings, commit or
 * rollback). Queries return the rows `rowsFor` chooses. Never opens a network connection.
 */
export class RecordingDriver implements Driver {
  readonly queries: CompiledQuery[] = [];
  readonly transactions: RecordedTransaction[] = [];

  constructor(private readonly rowsFor: RowsFor = () => []) {}

  init(): Promise<void> {
    return Promise.resolve();
  }

  acquireConnection(): Promise<DatabaseConnection> {
    const { queries, rowsFor } = this;
    return Promise.resolve({
      executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
        queries.push(query);
        return Promise.resolve({ rows: rowsFor(query) as R[] });
      },
      streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
        throw new Error('streamQuery is not supported by the recording driver');
      },
    });
  }

  beginTransaction(_connection: DatabaseConnection, settings: TransactionSettings): Promise<void> {
    this.transactions.push({ settings: { ...settings } });
    return Promise.resolve();
  }

  commitTransaction(): Promise<void> {
    this.end('commit');
    return Promise.resolve();
  }

  rollbackTransaction(): Promise<void> {
    this.end('rollback');
    return Promise.resolve();
  }

  releaseConnection(): Promise<void> {
    return Promise.resolve();
  }

  destroy(): Promise<void> {
    return Promise.resolve();
  }

  private end(outcome: 'commit' | 'rollback'): void {
    const current = this.transactions.at(-1);
    if (current !== undefined) {
      current.outcome = outcome;
    }
  }
}

/** Kysely over a RecordingDriver, together with the driver for assertions. */
export function recordingKysely(rowsFor?: RowsFor): { db: Kysely<Database>; driver: RecordingDriver } {
  const driver = new RecordingDriver(rowsFor);
  return { db: kyselyWith(driver), driver };
}
