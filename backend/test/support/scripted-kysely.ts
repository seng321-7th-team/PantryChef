import type { CompiledQuery, DatabaseConnection, Kysely, QueryResult } from 'kysely';
import type { Database } from '../../src/database/database.types';
import { kyselyWith } from './fake-kysely';
import { RecordingDriver } from './recording-kysely';

/** Chooses the whole result of a query, `numAffectedRows` included; `index` counts from 0. */
export type ResultFor = (query: CompiledQuery, index: number) => QueryResult<unknown>;

/**
 * A RecordingDriver whose queries return a whole QueryResult, so that an UPDATE or an
 * `INSERT ... SELECT` can report how many rows it changed. Never opens a network connection.
 */
export class ScriptedDriver extends RecordingDriver {
  constructor(private readonly resultFor: ResultFor) {
    super();
  }

  override acquireConnection(): Promise<DatabaseConnection> {
    const { queries, resultFor } = this;
    return Promise.resolve({
      executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
        queries.push(query);
        return Promise.resolve(resultFor(query, queries.length - 1) as QueryResult<R>);
      },
      streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
        throw new Error('streamQuery is not supported by the scripted driver');
      },
    });
  }
}

/** Kysely over a ScriptedDriver, together with the driver for assertions. */
export function scriptedKysely(resultFor: ResultFor): { db: Kysely<Database>; driver: ScriptedDriver } {
  const driver = new ScriptedDriver(resultFor);
  return { db: kyselyWith(driver), driver };
}
