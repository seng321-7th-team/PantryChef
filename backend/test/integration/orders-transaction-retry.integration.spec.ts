import { Logger } from '@nestjs/common';
import { sql, type Kysely, type Transaction } from 'kysely';
import { ProblemException } from '../../src/common/problem/problem-details';
import type { Database } from '../../src/database/database.types';
import { runInTransaction } from '../../src/database/transaction';
import { createMigratedSchema, describeWithDatabase, type MigratedSchema } from '../support/integration-schema';

/**
 * runInTransaction on a real PostgreSQL server (S3-16 plan §10, item 10): a real deadlock
 * (40P01) is retried and both transactions finish; the read-only snapshot settings reach the
 * server. Uses its own schema, like initial-schema.integration.spec.ts.
 */

/** Resolves for everyone once `parties` callers have arrived. */
function barrier(parties: number): () => Promise<void> {
  let arrived = 0;
  let release: () => void = () => undefined;
  const allArrived = new Promise<void>((resolve) => {
    release = resolve;
  });
  return () => {
    arrived += 1;
    if (arrived === parties) {
      release();
    }
    return allArrived;
  };
}

describeWithDatabase('runInTransaction on PostgreSQL', () => {
  jest.setTimeout(30_000);

  let schema: MigratedSchema;
  let db: Kysely<Database>;
  let warn: jest.SpyInstance;
  const noWait = { sleep: () => Promise.resolve() };

  beforeAll(async () => {
    schema = await createMigratedSchema('orders_tx');
    db = schema.db;
  });

  afterAll(async () => {
    await schema.drop();
  });

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  async function insertMenuItem(name: string): Promise<string> {
    const { id } = await db
      .insertInto('menu_items')
      .values({ name, price: '10.00' })
      .returning('id')
      .executeTakeFirstOrThrow();
    return id;
  }

  async function lockAndBump(trx: Transaction<Database>, id: string): Promise<void> {
    await trx.selectFrom('menu_items').select('id').where('id', '=', id).forUpdate().execute();
    await trx
      .updateTable('menu_items')
      .set((eb) => ({ price: eb('price', '+', '1') }))
      .where('id', '=', id)
      .execute();
  }

  it('retries the transaction that PostgreSQL ends with a deadlock (40P01), so both finish', async () => {
    const first = await insertMenuItem('Deadlock A');
    const second = await insertMenuItem('Deadlock B');
    const bothHoldTheirFirstLock = barrier(2);
    const attempts = { forward: 0, backward: 0 };

    // Each transaction locks one row, waits until the other holds the other row, then asks
    // for it: a lock cycle that PostgreSQL breaks after deadlock_timeout.
    const forward = runInTransaction(
      db,
      async (trx) => {
        attempts.forward += 1;
        await lockAndBump(trx, first);
        await bothHoldTheirFirstLock();
        await lockAndBump(trx, second);
        return 'forward';
      },
      noWait,
    );
    const backward = runInTransaction(
      db,
      async (trx) => {
        attempts.backward += 1;
        await lockAndBump(trx, second);
        await bothHoldTheirFirstLock();
        await lockAndBump(trx, first);
        return 'backward';
      },
      noWait,
    );

    await expect(Promise.all([forward, backward])).resolves.toEqual(['forward', 'backward']);

    // One of them ran twice: its first attempt was rolled back by the deadlock.
    expect(attempts.forward + attempts.backward).toBe(3);
    expect(warn.mock.calls).toEqual([['Transaction failed with SQLSTATE 40P01 on attempt 1 of 3; retrying.']]);
    // Every committed attempt added 1 to both rows; the rolled-back attempt left nothing.
    const prices = await db
      .selectFrom('menu_items')
      .select(['id', 'price'])
      .where('id', 'in', [first, second])
      .execute();
    expect(prices.map((row) => row.price)).toEqual(['12.00', '12.00']);
  });

  it('starts REPEATABLE READ READ ONLY transactions on the server', async () => {
    const settings = await runInTransaction(
      db,
      async (trx) => {
        const { rows } = await sql<{ isolation: string; read_only: string }>`
          SELECT current_setting('transaction_isolation') AS isolation,
                 current_setting('transaction_read_only') AS read_only`.execute(trx);
        return rows[0];
      },
      { ...noWait, isolationLevel: 'repeatable read', readOnly: true },
    );

    expect(settings).toEqual({ isolation: 'repeatable read', read_only: 'on' });
  });

  it('does not retry other database errors, such as a write in a read-only transaction', async () => {
    const id = await insertMenuItem('Read only');
    let calls = 0;

    const error = await runInTransaction(
      db,
      async (trx) => {
        calls += 1;
        await lockAndBump(trx, id);
      },
      { ...noWait, readOnly: true },
    ).catch((reason: unknown) => reason);

    expect(error).not.toBeInstanceOf(ProblemException);
    expect((error as { code?: string }).code).toBe('25006');
    expect(calls).toBe(1);
    expect(warn).not.toHaveBeenCalled();
  });
});
