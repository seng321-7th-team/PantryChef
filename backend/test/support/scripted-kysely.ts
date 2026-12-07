import type { CompiledQuery, DatabaseConnection, Driver, Kysely, QueryResult } from 'kysely';
import type { Database } from '../../src/database/database.types';
import { kyselyWith } from './fake-kysely';

/** The rows for one query, or the error it fails with. */
export type ScriptedAnswer = ReadonlyArray<Record<string, unknown>> | Error;

/**
 * Kysely over a driver that answers each query with the next scripted answer and records the SQL,
 * the bind values and the transaction calls (`begin`, `query`, `commit`, `rollback`) in order.
 * A test can push its own events into `events` to show where a stubbed dependency was called.
 * For unit tests only: it says nothing about how PostgreSQL runs the SQL.
 */
export class ScriptedDriver implements Driver {
  readonly events: string[] = [];
  readonly queries: Array<{ sql: string; parameters: readonly unknown[] }> = [];
  private readonly answers: ScriptedAnswer[] = [];

  answer(...answers: ScriptedAnswer[]): void {
    this.answers.push(...answers);
  }

  init(): Promise<void> {
    return Promise.resolve();
  }

  acquireConnection(): Promise<DatabaseConnection> {
    const connection: DatabaseConnection = {
      executeQuery: <R>(query: CompiledQuery): Promise<QueryResult<R>> => {
        this.queries.push({ sql: query.sql, parameters: query.parameters });
        this.events.push('query');
        const next = this.answers.shift() ?? [];
        if (next instanceof Error) return Promise.reject(next);
        return Promise.resolve({ rows: [...next] as R[] });
      },
      streamQuery: () => {
        throw new Error('streamQuery is not supported by ScriptedDriver');
      },
    };
    return Promise.resolve(connection);
  }

  beginTransaction(): Promise<void> {
    return this.record('begin');
  }

  commitTransaction(): Promise<void> {
    return this.record('commit');
  }

  rollbackTransaction(): Promise<void> {
    return this.record('rollback');
  }

  releaseConnection(): Promise<void> {
    return Promise.resolve();
  }

  destroy(): Promise<void> {
    return Promise.resolve();
  }

  private record(event: string): Promise<void> {
    this.events.push(event);
    return Promise.resolve();
  }
}

export function scriptedKysely(): { db: Kysely<Database>; driver: ScriptedDriver } {
  const driver = new ScriptedDriver();
  return { db: kyselyWith(driver), driver };
}
