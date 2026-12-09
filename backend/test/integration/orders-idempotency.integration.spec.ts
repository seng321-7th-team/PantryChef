import { Logger } from '@nestjs/common';
import { sql, type ControlledTransaction, type Kysely } from 'kysely';
import { ErrorCode } from '../../src/common/problem/error-code';
import { ProblemException } from '../../src/common/problem/problem-details';
import type { Database } from '../../src/database/database.types';
import {
  CREATE_ORDER_SCOPE,
  IdempotencyService,
  updateOrderStatusScope,
  type IdempotencyClaim,
  type IdempotencyCompletion,
} from '../../src/orders/idempotency/idempotency.service';
import { requestHash } from '../../src/orders/idempotency/request-hash';
import { createMigratedSchema, describeWithDatabase, type MigratedSchema } from '../support/integration-schema';
import { backendPid, waitUntilWaitingForLock } from '../support/wait-for-lock';

/**
 * IdempotencyService on a real PostgreSQL server (S3-16, contract 0.4.0 "Duplicate-request
 * protection"). Two transactions, A and B, use the same key; the test proves with
 * pg_stat_activity that B really waits for A's lock before A finishes. No POST /orders flow:
 * the service is called directly. Uses its own schema (test/support/integration-schema.ts).
 */

const BODY = { tableLabel: 'T12', items: [{ menuItemId: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01', quantity: 2 }] };
const HASH = requestHash(BODY);
const OTHER_HASH = requestHash({ ...BODY, tableLabel: 'T13' });
const ORDER_ID = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';

function savedResponse(orderNumber: number) {
  return {
    status: 201,
    body: { id: ORDER_ID, orderNumber, status: 'PENDING' },
    headers: { Location: `/v1/orders/${ORDER_ID}` },
  };
}

type Tx = ControlledTransaction<Database>;

describeWithDatabase('IdempotencyService on PostgreSQL', () => {
  jest.setTimeout(30_000);

  let schema: MigratedSchema;
  let db: Kysely<Database>;
  let userId: string;
  let otherUserId: string;
  let logError: jest.SpyInstance;
  const service = new IdempotencyService();

  function claimFor(key: string, hash: Buffer = HASH, user = userId): IdempotencyClaim {
    return { userId: user, scope: CREATE_ORDER_SCOPE, key, requestHash: hash };
  }

  function completionFor(key: string, orderNumber: number): IdempotencyCompletion {
    return { userId, scope: CREATE_ORDER_SCOPE, key, response: savedResponse(orderNumber) };
  }

  async function open(): Promise<{ trx: Tx; pid: number }> {
    const trx = await db.startTransaction().execute();
    return { trx, pid: await backendPid(trx) };
  }

  /** Rolls back a transaction that a failed test left open, so no connection stays blocked. */
  async function close(trx: Tx | undefined): Promise<void> {
    if (trx !== undefined && !trx.isCommitted && !trx.isRolledBack) {
      await trx.rollback().execute();
    }
  }

  async function records(key: string) {
    return db
      .selectFrom('idempotency_records')
      .select([
        'user_id',
        'operation_scope',
        'state',
        'response_status',
        'response_body',
        'response_headers',
        sql<number>`octet_length(request_hash)`.as('hash_bytes'),
        sql<boolean>`completed_at IS NOT NULL`.as('completed'),
      ])
      .where('idempotency_key', '=', key)
      .orderBy('user_id')
      .orderBy('operation_scope')
      .execute();
  }

  beforeAll(async () => {
    schema = await createMigratedSchema('orders_idempotency');
    db = schema.db;
    for (const username of ['it.idem.a', 'it.idem.b']) {
      const { id } = await db
        .insertInto('users')
        .values({ username, full_name: 'Idempotency Waiter', password_hash: 'x', role: 'WAITER' })
        .returning('id')
        .executeTakeFirstOrThrow();
      if (username === 'it.idem.a') {
        userId = id;
      } else {
        otherUserId = id;
      }
    }
  });

  afterAll(async () => {
    await schema.drop();
  });

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    logError.mockRestore();
  });

  type Claim = ReturnType<IdempotencyService['claim']>;

  /**
   * Opens A and B, runs `work`, and always ends both: A first, so that a B still waiting for
   * A's lock can finish its statement before it is rolled back.
   */
  async function withTwoTransactions(work: (a: Tx, b: Tx, bPid: number) => Promise<void>): Promise<void> {
    const a = await open();
    const b = await open();
    try {
      await work(a.trx, b.trx, b.pid);
    } finally {
      await close(a.trx);
      await close(b.trx);
    }
  }

  /**
   * A claims `key` and keeps its transaction open; B claims the same key with `bHash` and must
   * block on A's lock. Returns B's pending claim once PostgreSQL reports the lock wait.
   */
  async function blockBehindA(a: Tx, b: Tx, bPid: number, key: string, bHash: Buffer): Promise<{ bClaim: Claim }> {
    await expect(service.claim(a, claimFor(key))).resolves.toEqual({ outcome: 'claimed' });

    const bClaim = service.claim(b, claimFor(key, bHash));
    // Marks a rejection as handled if the test fails before it looks at B's result.
    bClaim.catch(() => undefined);
    const waitEvent = await waitUntilWaitingForLock(db, bPid, { pending: bClaim });

    // B waits for A's transaction to end, which is how ON CONFLICT handles an uncommitted key.
    expect(waitEvent).toBe('transactionid');
    return { bClaim };
  }

  describe('two transactions with the same key', () => {
    it('A completes and commits: B, which was waiting, receives the saved response', async () => {
      const key = 'concurrent-commit-0001';
      await withTwoTransactions(async (a, b, bPid) => {
        const { bClaim } = await blockBehindA(a, b, bPid, key, HASH);
        await service.complete(a, completionFor(key, 1042));
        await a.commit().execute();

        await expect(bClaim).resolves.toEqual({ outcome: 'replay', response: savedResponse(1042) });
        await b.commit().execute();
      });

      expect(await records(key)).toEqual([
        {
          user_id: userId,
          operation_scope: 'POST /orders',
          state: 'COMPLETED',
          response_status: 201,
          response_body: savedResponse(1042).body,
          response_headers: savedResponse(1042).headers,
          hash_bytes: 32,
          completed: true,
        },
      ]);
    });

    it('A rolls back: B, which was waiting, claims the key as a new request, and one record remains', async () => {
      const key = 'concurrent-rollback-0001';
      await withTwoTransactions(async (a, b, bPid) => {
        const { bClaim } = await blockBehindA(a, b, bPid, key, HASH);
        await a.rollback().execute();

        await expect(bClaim).resolves.toEqual({ outcome: 'claimed' });
        await service.complete(b, completionFor(key, 1043));
        await b.commit().execute();
      });

      const saved = await records(key);
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ state: 'COMPLETED', response_body: savedResponse(1043).body });
    });

    it("A commits, B sent a different body: B gets 422 IDEMPOTENCY_KEY_REUSED and A's record stays", async () => {
      const key = 'concurrent-reused-0001';
      await withTwoTransactions(async (a, b, bPid) => {
        const { bClaim } = await blockBehindA(a, b, bPid, key, OTHER_HASH);
        await service.complete(a, completionFor(key, 1044));
        await a.commit().execute();

        const error = await bClaim.catch((reason: unknown) => reason);
        expect(error).toBeInstanceOf(ProblemException);
        expect((error as ProblemException).getStatus()).toBe(422);
        expect((error as ProblemException).code).toBe(ErrorCode.IDEMPOTENCY_KEY_REUSED);
        await b.rollback().execute();
      });

      const saved = await records(key);
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ state: 'COMPLETED', response_body: savedResponse(1044).body });
    });
  });

  describe('one request after another', () => {
    async function claimAndComplete(key: string, orderNumber: number): Promise<void> {
      await db.transaction().execute(async (trx) => {
        await expect(service.claim(trx, claimFor(key))).resolves.toEqual({ outcome: 'claimed' });
        await service.complete(trx, completionFor(key, orderNumber));
      });
    }

    it('replays a committed response to a later request with the same key and body', async () => {
      const key = 'sequential-replay-0001';
      await claimAndComplete(key, 2001);

      const result = await db.transaction().execute((trx) => service.claim(trx, claimFor(key)));

      expect(result).toEqual({ outcome: 'replay', response: savedResponse(2001) });
      expect(await records(key)).toHaveLength(1);
    });

    it('rolls the claim back with the transaction, so a key that failed is new again', async () => {
      const key = 'sequential-failed-0001';
      const failure = new ProblemException(409, ErrorCode.INSUFFICIENT_STOCK, 'Insufficient stock');

      await expect(
        db.transaction().execute(async (trx) => {
          await service.claim(trx, claimFor(key));
          throw failure;
        }),
      ).rejects.toBe(failure);
      expect(await records(key)).toEqual([]);

      await claimAndComplete(key, 2002);
      expect(await records(key)).toHaveLength(1);
    });

    it('keeps keys apart per user and per scope', async () => {
      const key = 'sequential-scoped-0001';
      await claimAndComplete(key, 2003);

      const otherUser = await db.transaction().execute((trx) => service.claim(trx, claimFor(key, HASH, otherUserId)));
      const otherScope = await db
        .transaction()
        .execute((trx) => service.claim(trx, { ...claimFor(key), scope: updateOrderStatusScope(ORDER_ID) }));

      expect(otherUser).toEqual({ outcome: 'claimed' });
      expect(otherScope).toEqual({ outcome: 'claimed' });
      expect((await records(key)).map((row) => [row.user_id === userId ? 'user' : 'other user', row.operation_scope, row.state])).toEqual(
        expect.arrayContaining([
          ['user', 'POST /orders', 'COMPLETED'],
          ['user', `PATCH /orders/${ORDER_ID}/status`, 'IN_PROGRESS'],
          ['other user', 'POST /orders', 'IN_PROGRESS'],
        ]),
      );
    });

    it('fails with a plain error (500) when a committed record is IN_PROGRESS', async () => {
      const key = 'sequential-in-progress-0001';
      // Breaks the invariant on purpose: commits a claim without its response.
      await db.transaction().execute((trx) => service.claim(trx, claimFor(key)));

      const error = await db
        .transaction()
        .execute((trx) => service.claim(trx, claimFor(key)))
        .catch((reason: unknown) => reason);

      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(ProblemException);
      expect(logError).toHaveBeenCalledTimes(1);
    });

    it('completes a claim only once, and never a key that was not claimed', async () => {
      const key = 'sequential-complete-0001';
      await claimAndComplete(key, 2004);

      await expect(db.transaction().execute((trx) => service.complete(trx, completionFor(key, 2005)))).rejects.toThrow(
        'Expected to complete 1 claimed idempotency record, completed 0.',
      );
      await expect(
        db.transaction().execute((trx) => service.complete(trx, completionFor('never-claimed-0001', 2006))),
      ).rejects.toThrow('Expected to complete 1 claimed idempotency record, completed 0.');
      expect((await records(key))[0]).toMatchObject({ response_body: savedResponse(2004).body });
    });
  });
});
