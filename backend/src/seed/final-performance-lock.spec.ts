import type { Kysely } from 'kysely';
import type { Database } from '../database/database.types';
import {
  PERFORMANCE_FIXTURE_LOCK_KEY,
  withPerformanceFixtureLock,
} from './final-performance-fixtures';

function createLockFixture(
  databaseName = 'pantrychef_s4_performance',
) {
  const events: string[] = [];

  const executeQuery = jest.fn((query: {
    sql: string;
    parameters: readonly unknown[];
  }) => {
    if (query.sql.includes('current_database()')) {
      events.push('identity');

      return {
        rows: [{ database_name: databaseName }],
      };
    }

    expect(query.parameters).toEqual([
      PERFORMANCE_FIXTURE_LOCK_KEY,
    ]);

    if (query.sql.includes('pg_advisory_unlock')) {
      events.push('unlock');
      return { rows: [] };
    }

    if (query.sql.includes('pg_advisory_lock')) {
      events.push('lock');
      return { rows: [] };
    }

    throw new Error('Unexpected SQL query');
  });

  const connection = {
    getExecutor: () => ({
      transformQuery: (node: unknown) => node,
      compileQuery: (node: {
        sqlFragments: readonly string[];
        parameters: readonly { value: unknown }[];
      }) => ({
        sql: node.sqlFragments.join('$1'),
        parameters: node.parameters.map(
          (parameter) => parameter.value,
        ),
      }),
      executeQuery,
    }),
  } as unknown as Kysely<Database>;

  const db = {
    connection: () => ({
      execute: async (
        callback: (conn: Kysely<Database>) => Promise<unknown>,
      ) => callback(connection),
    }),
  } as unknown as Kysely<Database>;

  return { db, events, executeQuery };
}

describe('S4-11 performance fixture advisory lock', () => {
  it('acquires the lock before work and releases it afterwards', async () => {
    const f = createLockFixture();

    const result = await withPerformanceFixtureLock(
      f.db,
      () => {
        f.events.push('work');
        return Promise.resolve('completed');
      },
    );

    expect(result).toBe('completed');

    expect(f.events).toEqual([
      'identity', 'lock', 'work', 'unlock',
    ]);

    expect(f.executeQuery).toHaveBeenCalledTimes(3);
  });

  it('releases the lock when fixture preparation fails', async () => {
    const f = createLockFixture();

    await expect(
      withPerformanceFixtureLock(f.db, () => {
        f.events.push('work');
        return Promise.reject(new Error('Fixture preparation failed'));
      }),
    ).rejects.toThrow('Fixture preparation failed');

    expect(f.events).toEqual([
      'identity', 'lock', 'work', 'unlock',
    ]);
  });

  it('rejects an unrelated database before acquiring the lock', async () => {
    const f = createLockFixture('unrelated_database');
    const work = jest.fn(() => Promise.resolve('completed'));

    await expect(
      withPerformanceFixtureLock(f.db, work),
    ).rejects.toThrow(
      'Unexpected performance fixture database',
    );

    expect(work).not.toHaveBeenCalled();
    expect(f.events).toEqual(['identity']);
    expect(f.executeQuery).toHaveBeenCalledTimes(1);
  });
});
