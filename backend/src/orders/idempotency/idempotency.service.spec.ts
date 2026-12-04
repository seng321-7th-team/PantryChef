import { Logger } from '@nestjs/common';
import type { CompiledQuery, DatabaseConnection, QueryResult } from 'kysely';
import { kyselyWith } from '../../../test/support/fake-kysely';
import { RecordingDriver } from '../../../test/support/recording-kysely';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';
import {
  CREATE_ORDER_SCOPE,
  IdempotencyService,
  UPDATE_ORDER_STATUS_SCOPE,
  updateOrderStatusScope,
  type IdempotencyClaim,
  type IdempotencyCompletion,
} from './idempotency.service';

const USER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';
const KEY = 'order-key-0001';
const HASH = Buffer.alloc(32, 1);
const OTHER_HASH = Buffer.alloc(32, 2);
const ORDER_BODY = { id: '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11', status: 'PENDING', items: [{ quantity: 2 }] };
const LOCATION = { Location: '/v1/orders/7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11' };

const CLAIM: IdempotencyClaim = { userId: USER_ID, scope: CREATE_ORDER_SCOPE, key: KEY, requestHash: HASH };
const COMPLETION: IdempotencyCompletion = {
  userId: USER_ID,
  scope: CREATE_ORDER_SCOPE,
  key: KEY,
  response: { status: 201, body: ORDER_BODY, headers: LOCATION },
};

/** A RecordingDriver whose queries return a whole QueryResult, so UPDATE can report affected rows. */
class ScriptedDriver extends RecordingDriver {
  constructor(private readonly resultFor: (query: CompiledQuery, index: number) => QueryResult<unknown>) {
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

interface SavedRecord {
  request_hash: Buffer;
  state: 'IN_PROGRESS' | 'COMPLETED';
  response_status: number | null;
  response_body: unknown;
  response_headers: Record<string, unknown> | null;
}

const COMPLETED: SavedRecord = {
  request_hash: HASH,
  state: 'COMPLETED',
  response_status: 201,
  response_body: ORDER_BODY,
  response_headers: LOCATION,
};

/**
 * Answers the claim statements in turn: `inserts[n]` says whether the n-th INSERT returns a row;
 * `records[n]` is what the n-th SELECT finds.
 */
function claimDriver(inserts: boolean[], records: Array<SavedRecord | undefined>): ScriptedDriver {
  let insert = 0;
  let select = 0;
  return new ScriptedDriver((query) => {
    if (query.sql.startsWith('insert into "idempotency_records"')) {
      return { rows: inserts[insert++] ? [{ created_at: new Date() }] : [] };
    }
    if (query.sql.startsWith('select')) {
      const record = records[select++];
      return { rows: record === undefined ? [] : [record] };
    }
    throw new Error(`Unexpected query: ${query.sql}`);
  });
}

async function claimWith(driver: ScriptedDriver, claim: IdempotencyClaim = CLAIM) {
  const service = new IdempotencyService();
  return kyselyWith(driver)
    .transaction()
    .execute((tx) => service.claim(tx, claim));
}

async function completeWith(driver: ScriptedDriver, completion: IdempotencyCompletion = COMPLETION) {
  const service = new IdempotencyService();
  return kyselyWith(driver)
    .transaction()
    .execute((tx) => service.complete(tx, completion));
}

describe('IdempotencyService', () => {
  let logError: jest.SpyInstance;

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    logError.mockRestore();
  });

  function loggedError(): string {
    return String((logError.mock.calls as unknown[][])[0][0]);
  }

  describe('claim', () => {
    it('claims a new key with INSERT ... ON CONFLICT DO NOTHING inside the caller transaction', async () => {
      const driver = claimDriver([true], []);

      await expect(claimWith(driver)).resolves.toEqual({ outcome: 'claimed' });

      expect(driver.queries).toHaveLength(1);
      expect(driver.queries[0].sql).toBe(
        'insert into "idempotency_records" ("user_id", "operation_scope", "idempotency_key", "request_hash", "state") ' +
          'values ($1, $2, $3, $4, $5) on conflict ("user_id", "operation_scope", "idempotency_key") do nothing returning "created_at"',
      );
      expect(driver.queries[0].parameters).toEqual([USER_ID, 'POST /orders', KEY, HASH, 'IN_PROGRESS']);
      expect(driver.transactions).toEqual([{ settings: {}, outcome: 'commit' }]);
    });

    it('replays the saved status, body and headers when the same key comes with the same body', async () => {
      const driver = claimDriver([false], [COMPLETED]);

      await expect(claimWith(driver)).resolves.toEqual({
        outcome: 'replay',
        response: { status: 201, body: ORDER_BODY, headers: LOCATION },
      });

      expect(driver.queries[1].sql).toBe(
        'select "request_hash", "state", "response_status", "response_body", "response_headers" from "idempotency_records" ' +
          'where "user_id" = $1 and "operation_scope" = $2 and "idempotency_key" = $3',
      );
      expect(driver.queries[1].parameters).toEqual([USER_ID, 'POST /orders', KEY]);
    });

    it('replays a record without headers with no headers', async () => {
      const driver = claimDriver([false], [{ ...COMPLETED, response_headers: null }]);

      await expect(claimWith(driver)).resolves.toEqual({
        outcome: 'replay',
        response: { status: 201, body: ORDER_BODY, headers: {} },
      });
    });

    it('rejects the same key with a different body: 422 IDEMPOTENCY_KEY_REUSED', async () => {
      const driver = claimDriver([false], [{ ...COMPLETED, request_hash: OTHER_HASH }]);

      const error = await claimWith(driver).catch((reason: unknown) => reason);

      expect(error).toBeInstanceOf(ProblemException);
      expect((error as ProblemException).getStatus()).toBe(422);
      expect((error as ProblemException).toProblem()).toMatchObject({
        code: ErrorCode.IDEMPOTENCY_KEY_REUSED,
        title: 'Idempotency key reused',
      });
      expect(driver.transactions).toEqual([{ settings: {}, outcome: 'rollback' }]);
    });

    it.each([
      ['the same body', HASH],
      ['a different body', OTHER_HASH],
    ])('fails with a plain error (500) and logs without request data when a committed record is IN_PROGRESS, for %s', async (_case, hash) => {
      const driver = claimDriver(
        [false],
        [{ request_hash: hash, state: 'IN_PROGRESS', response_status: null, response_body: null, response_headers: null }],
      );

      const error = await claimWith(driver).catch((reason: unknown) => reason);

      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(ProblemException);
      expect(logError).toHaveBeenCalledTimes(1);
      const message = loggedError();
      expect(message).toBe(
        'Idempotency record in scope "POST /orders" is in an unexpected state (IN_PROGRESS) outside its own transaction.',
      );
      expect(message).not.toContain(KEY);
      expect(message).not.toContain(USER_ID);
    });

    it('logs only the scope template for a status change, never the order id', async () => {
      const orderId = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';
      const driver = claimDriver(
        [false],
        [{ request_hash: HASH, state: 'IN_PROGRESS', response_status: null, response_body: null, response_headers: null }],
      );

      await claimWith(driver, { ...CLAIM, scope: updateOrderStatusScope(orderId) }).catch(() => undefined);

      expect(loggedError()).toContain('"PATCH /orders/{orderId}/status"');
      expect(loggedError()).not.toContain(orderId);
    });

    it('claims again when the conflicting record was deleted before it could be read', async () => {
      const driver = claimDriver([false, true], [undefined]);

      await expect(claimWith(driver)).resolves.toEqual({ outcome: 'claimed' });
      expect(driver.queries.map((query) => query.sql.split(' ')[0])).toEqual(['insert', 'select', 'insert']);
    });

    it('gives up after two attempts that both lose the record', async () => {
      const driver = claimDriver([false, false], [undefined, undefined]);

      await expect(claimWith(driver)).rejects.toThrow('The idempotency key could not be claimed in 2 attempts.');
    });

    it('rejects a saved header that is not a string', async () => {
      const driver = claimDriver([false], [{ ...COMPLETED, response_headers: { Location: 42 } }]);

      await expect(claimWith(driver)).rejects.toThrow('Saved response header Location is not a string.');
    });
  });

  describe('complete', () => {
    it('stores the response of the claimed record and requires exactly one IN_PROGRESS row', async () => {
      const driver = new ScriptedDriver(() => ({ rows: [], numAffectedRows: 1n }));

      await expect(completeWith(driver)).resolves.toBeUndefined();

      expect(driver.queries).toHaveLength(1);
      expect(driver.queries[0].sql).toBe(
        'update "idempotency_records" set "state" = $1, "response_status" = $2, "response_body" = cast($3 as jsonb), ' +
          '"response_headers" = cast($4 as jsonb), "completed_at" = now() ' +
          'where "user_id" = $5 and "operation_scope" = $6 and "idempotency_key" = $7 and "state" = $8',
      );
      expect(driver.queries[0].parameters).toEqual([
        'COMPLETED',
        201,
        JSON.stringify(ORDER_BODY),
        JSON.stringify(LOCATION),
        USER_ID,
        'POST /orders',
        KEY,
        'IN_PROGRESS',
      ]);
    });

    it('stores a JSON array body as JSON text, not as a PostgreSQL array', async () => {
      const driver = new ScriptedDriver(() => ({ rows: [], numAffectedRows: 1n }));

      await completeWith(driver, { ...COMPLETION, response: { status: 200, body: [1, 2], headers: {} } });

      expect(driver.queries[0].parameters.slice(1, 4)).toEqual([200, '[1,2]', '{}']);
    });

    it.each([0n, 2n])('fails when %s rows match instead of 1', async (count) => {
      const driver = new ScriptedDriver(() => ({ rows: [], numAffectedRows: count }));

      await expect(completeWith(driver)).rejects.toThrow(`Expected to complete 1 claimed idempotency record, completed ${count}.`);
    });

    it.each([199, 300, 409, 500, 201.5])('refuses to store a non-2xx status (%s) and sends no query', async (status) => {
      const driver = new ScriptedDriver(() => ({ rows: [], numAffectedRows: 1n }));

      await expect(completeWith(driver, { ...COMPLETION, response: { ...COMPLETION.response, status } })).rejects.toThrow(
        `Only 2xx responses are stored for an idempotency key, not ${status}.`,
      );
      expect(driver.queries).toEqual([]);
    });
  });
});

describe('idempotency scopes', () => {
  it('uses the operation as the contract writes it', () => {
    expect(CREATE_ORDER_SCOPE).toBe('POST /orders');
    expect(UPDATE_ORDER_STATUS_SCOPE).toBe('PATCH /orders/{orderId}/status');
  });

  it('scopes a status change to the order, with the id in lower case', () => {
    expect(updateOrderStatusScope('7D1F0C2E-5B7A-4C1E-9A3F-2F6B8F0D9A11')).toBe(
      'PATCH /orders/7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11/status',
    );
  });
});
