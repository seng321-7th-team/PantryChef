import { Logger } from '@nestjs/common';
import { recordingKysely } from '../../test/support/recording-kysely';
import { ErrorCode } from '../common/problem/error-code';
import { ProblemException } from '../common/problem/problem-details';
import {
  MAX_TRANSACTION_ATTEMPTS,
  retryableSqlStateOf,
  retryDelayMs,
  runInTransaction,
  type TransactionOptions,
} from './transaction';

/** The shape of a `pg` DatabaseError: a message and a SQLSTATE `code`. */
function pgError(code: string, message = `error ${code}`): Error {
  return Object.assign(new Error(message), { code });
}

describe('runInTransaction', () => {
  let warn: jest.SpyInstance;
  let sleep: jest.Mock<Promise<void>, [number]>;
  let options: TransactionOptions;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    sleep = jest.fn<Promise<void>, [number]>(() => Promise.resolve());
    options = { sleep, random: () => 0.5 };
  });

  afterEach(() => {
    warn.mockRestore();
  });

  /** A callback that fails with the given errors, in order, and then returns `result`. */
  function failingThen<T>(errors: Error[], result: T): jest.Mock<Promise<T>, []> {
    let call = 0;
    return jest.fn<Promise<T>, []>(() => {
      const error = errors[call++];
      return error === undefined ? Promise.resolve(result) : Promise.reject(error);
    });
  }

  it('commits and returns the result of the first attempt', async () => {
    const { db, driver } = recordingKysely();
    const work = failingThen([], 'done');

    await expect(runInTransaction(db, work, options)).resolves.toBe('done');

    expect(work).toHaveBeenCalledTimes(1);
    expect(driver.transactions).toEqual([{ settings: {}, outcome: 'commit' }]);
    expect(sleep).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('passes the transaction to the callback', async () => {
    const { db } = recordingKysely();
    let received: unknown;

    await runInTransaction(
      db,
      (trx) => {
        received = trx;
        return Promise.resolve();
      },
      options,
    );

    expect(received).toBeDefined();
    expect(received).not.toBe(db);
    expect((received as { isTransaction: boolean }).isTransaction).toBe(true);
  });

  it.each(['40P01', '40001'])('runs the whole callback again after %s and succeeds on the third attempt', async (code) => {
    const { db, driver } = recordingKysely();
    const work = failingThen([pgError(code), pgError(code)], 'done');

    await expect(runInTransaction(db, work, options)).resolves.toBe('done');

    expect(work).toHaveBeenCalledTimes(3);
    expect(driver.transactions.map((transaction) => transaction.outcome)).toEqual(['rollback', 'rollback', 'commit']);
    // random() = 0.5 → 50 ms per attempt: 50 ms after attempt 1, 100 ms after attempt 2.
    expect(sleep.mock.calls).toEqual([[50], [100]]);
  });

  it('retries a mix of deadlocks and serialization failures', async () => {
    const { db } = recordingKysely();
    const work = failingThen([pgError('40001'), pgError('40P01')], 42);

    await expect(runInTransaction(db, work, options)).resolves.toBe(42);
    expect(work).toHaveBeenCalledTimes(3);
  });

  it('throws 503 SERVICE_UNAVAILABLE with Retry-After when all three attempts fail', async () => {
    const { db, driver } = recordingKysely();
    const work = failingThen([pgError('40P01'), pgError('40P01'), pgError('40P01'), pgError('40P01')], 'never');

    const error = await runInTransaction(db, work, options).catch((reason: unknown) => reason);

    expect(MAX_TRANSACTION_ATTEMPTS).toBe(3);
    expect(work).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(driver.transactions.map((transaction) => transaction.outcome)).toEqual(['rollback', 'rollback', 'rollback']);
    expect(error).toBeInstanceOf(ProblemException);
    const problem = error as ProblemException;
    expect(problem.getStatus()).toBe(503);
    expect(problem.code).toBe(ErrorCode.SERVICE_UNAVAILABLE);
    expect(problem.retryAfterSeconds).toBe(5);
    expect(problem.toProblem().detail).toBe(
      'The transaction could not complete because of concurrent changes. Nothing was committed; retry after the Retry-After delay.',
    );
  });

  it('does not retry a ProblemException thrown by the callback', async () => {
    const { db, driver } = recordingKysely();
    const conflict = new ProblemException(409, ErrorCode.INSUFFICIENT_STOCK, 'Insufficient stock');
    const work = failingThen([conflict], 'never');

    await expect(runInTransaction(db, work, options)).rejects.toBe(conflict);

    expect(work).toHaveBeenCalledTimes(1);
    expect(driver.transactions).toEqual([{ settings: {}, outcome: 'rollback' }]);
    expect(sleep).not.toHaveBeenCalled();
  });

  it.each<[string, Error]>([
    ['a unique violation', pgError('23505')],
    ['a lost connection', Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })],
    ['an error without a code', new Error('boom')],
    // Rejecting with something that is not an Error must not break the retry check either.
    ['a value that is not an error', 'boom' as unknown as Error],
  ])('does not retry %s', async (_name, failure) => {
    const { db } = recordingKysely();
    const work = failingThen([failure], 'never');

    await expect(runInTransaction(db, work, options)).rejects.toBe(failure);
    expect(work).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('starts every attempt with the requested isolation level and access mode', async () => {
    const { db, driver } = recordingKysely();
    const work = failingThen([pgError('40001')], 'done');

    await runInTransaction(db, work, { ...options, isolationLevel: 'repeatable read', readOnly: true });

    expect(driver.transactions.map((transaction) => transaction.settings)).toEqual([
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    ]);
  });

  it('leaves the isolation level and access mode to the server by default', async () => {
    const { db, driver } = recordingKysely();

    await runInTransaction(db, () => Promise.resolve(), { ...options, readOnly: false });

    expect(driver.transactions[0].settings).toEqual({});
  });

  it('logs only the SQLSTATE and the attempt number, never the error message', async () => {
    const { db } = recordingKysely();
    const secret = 'detail with request data: table T12';
    const work = failingThen([pgError('40P01', secret), pgError('40001', secret), pgError('40P01', secret)], 'never');

    await runInTransaction(db, work, options).catch(() => undefined);

    expect(warn.mock.calls).toEqual([
      ['Transaction failed with SQLSTATE 40P01 on attempt 1 of 3; retrying.'],
      ['Transaction failed with SQLSTATE 40001 on attempt 2 of 3; retrying.'],
      ['Transaction failed with SQLSTATE 40P01 on attempt 3 of 3; giving up.'],
    ]);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('T12');
  });
});

describe('retryDelayMs', () => {
  it.each([
    [1, 0, 20],
    [1, 0.999999, 80],
    [2, 0, 40],
    [2, 0.999999, 160],
    [2, 0.5, 100],
  ])('after attempt %d with random() = %d waits %d ms', (attempt, random, expected) => {
    expect(retryDelayMs(attempt, () => random)).toBe(expected);
  });

  it('stays within 20–80 ms × attempt with Math.random', () => {
    for (let i = 0; i < 100; i++) {
      const delay = retryDelayMs(2);
      expect(delay).toBeGreaterThanOrEqual(40);
      expect(delay).toBeLessThanOrEqual(160);
    }
  });
});

describe('retryableSqlStateOf', () => {
  it.each([
    [pgError('40P01'), '40P01'],
    [pgError('40001'), '40001'],
    [pgError('40002'), undefined],
    [pgError('23505'), undefined],
    [new ProblemException(503, ErrorCode.SERVICE_UNAVAILABLE, 'Service unavailable'), undefined],
    [{ code: 40001 }, undefined],
    [null, undefined],
    ['40P01', undefined],
  ])('%p → %p', (error, expected) => {
    expect(retryableSqlStateOf(error)).toBe(expected);
  });
});
