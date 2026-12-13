import { Logger } from '@nestjs/common';
import { DummyDriver, type CompiledQuery, type DatabaseConnection, type QueryResult } from 'kysely';
import { kyselyWith } from '../../../test/support/fake-kysely';
import { DatabaseService } from '../../database/database.service';
import { IDEMPOTENCY_CLEANUP_INTERVAL_MS, IdempotencyCleanupService } from './idempotency-cleanup.service';

const HOUR = IDEMPOTENCY_CLEANUP_INTERVAL_MS;

type Answer = () => Promise<QueryResult<unknown>>;

const deleted = (count: bigint): Answer => () => Promise.resolve({ rows: [], numAffectedRows: count });

/** Records every statement and answers each one with the next of `answers` (the last one repeats). */
class ScriptedDriver extends DummyDriver {
  readonly queries: CompiledQuery[] = [];

  constructor(private readonly answers: Answer[]) {
    super();
  }

  override acquireConnection(): Promise<DatabaseConnection> {
    const { queries, answers } = this;
    return Promise.resolve({
      executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
        queries.push(query);
        const answer = answers[Math.min(queries.length, answers.length) - 1];
        return answer() as Promise<QueryResult<R>>;
      },
      streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
        throw new Error('streamQuery is not supported by the scripted driver');
      },
    });
  }
}

/** Lets every pending promise settle. setImmediate is not faked below. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('IdempotencyCleanupService', () => {
  const savedNodeEnv = process.env.NODE_ENV;
  let driver: ScriptedDriver;
  let service: IdempotencyCleanupService;
  let log: jest.SpyInstance;
  let logError: jest.SpyInstance;

  function createService(...answers: Answer[]): void {
    driver = new ScriptedDriver(answers.length > 0 ? answers : [deleted(3n)]);
    service = new IdempotencyCleanupService(new DatabaseService(kyselyWith(driver)));
  }

  /** Starts the service as Nest does outside Jest. */
  function bootstrapOutsideTests(): void {
    process.env.NODE_ENV = 'production';
    service.onApplicationBootstrap();
  }

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    createService();
  });

  afterEach(() => {
    service.onApplicationShutdown();
    jest.useRealTimers();
    jest.restoreAllMocks();
    process.env.NODE_ENV = savedNodeEnv;
  });

  it('deletes records older than 24 hours by the database clock, in one statement', async () => {
    await expect(service.runOnce()).resolves.toBe(3);

    expect(driver.queries).toHaveLength(1);
    expect(driver.queries[0].sql).toBe(
      `delete from "idempotency_records" where "created_at" < now() - interval '24 hours'`,
    );
    // No timestamp from the API: the cut-off is computed by PostgreSQL.
    expect(driver.queries[0].parameters).toEqual([]);
    expect(log).toHaveBeenCalledWith('Deleted 3 idempotency record(s) older than 24 hours.');
    expect(logError).not.toHaveBeenCalled();
  });

  it('runs once at start-up and then every hour', async () => {
    bootstrapOutsideTests();
    await settle();
    expect(driver.queries).toHaveLength(1);

    await jest.advanceTimersByTimeAsync(HOUR - 1);
    await settle();
    expect(driver.queries).toHaveLength(1);

    await jest.advanceTimersByTimeAsync(1);
    await settle();
    expect(driver.queries).toHaveLength(2);

    await jest.advanceTimersByTimeAsync(HOUR);
    await settle();
    expect(driver.queries).toHaveLength(3);
    expect(log).toHaveBeenCalledTimes(3);
  });

  it('uses one hourly timer that does not keep the process alive', () => {
    const setIntervalSpy = jest.spyOn(global, 'setInterval');

    bootstrapOutsideTests();

    expect(setIntervalSpy).toHaveBeenCalledTimes(1);
    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), HOUR);
    const timer = setIntervalSpy.mock.results[0].value as NodeJS.Timeout;
    expect(timer.hasRef()).toBe(false);
    expect(jest.getTimerCount()).toBe(1);
  });

  it('does not start by itself under Jest (NODE_ENV=test)', async () => {
    process.env.NODE_ENV = 'test';

    service.onApplicationBootstrap();
    await settle();
    await jest.advanceTimersByTimeAsync(2 * HOUR);
    await settle();

    expect(driver.queries).toHaveLength(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('clears the timer on shutdown', async () => {
    bootstrapOutsideTests();
    await settle();

    service.onApplicationShutdown();
    expect(jest.getTimerCount()).toBe(0);

    await jest.advanceTimersByTimeAsync(3 * HOUR);
    await settle();
    expect(driver.queries).toHaveLength(1);
  });

  it('logs a failed run with its error code only, does not reject, and tries again in the next run', async () => {
    const shuttingDown = Object.assign(
      new Error('terminating connection due to administrator command (host 10.0.0.5)'),
      { code: '57P01' },
    );
    createService(() => Promise.reject(shuttingDown), deleted(2n));

    bootstrapOutsideTests();
    await settle();

    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledWith(
      'Idempotency record cleanup failed (code 57P01); the next run tries again.',
    );
    expect(log).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(HOUR);
    await settle();
    expect(driver.queries).toHaveLength(2);
    expect(log).toHaveBeenCalledWith('Deleted 2 idempotency record(s) older than 24 hours.');
  });

  it.each([
    ['an Error without a code', new Error('timeout exceeded when trying to connect')],
    ['a thrown string', 'unexpected'],
  ])('resolves to undefined when a run fails, and logs "none" for %s', async (_name, reason) => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a driver may reject with anything
    createService(() => Promise.reject(reason));

    await expect(service.runOnce()).resolves.toBeUndefined();

    expect(logError).toHaveBeenCalledWith(
      'Idempotency record cleanup failed (code none); the next run tries again.',
    );
  });

  it('skips a run while the previous one is still going', async () => {
    let finishFirstRun: (result: QueryResult<unknown>) => void = () => undefined;
    const firstRun = new Promise<QueryResult<unknown>>((resolve) => {
      finishFirstRun = resolve;
    });
    createService(() => firstRun, deleted(1n));

    bootstrapOutsideTests();
    await settle();
    expect(driver.queries).toHaveLength(1);

    // The hourly run and a direct call both arrive while the first DELETE is still running.
    await jest.advanceTimersByTimeAsync(HOUR);
    await settle();
    await expect(service.runOnce()).resolves.toBeUndefined();
    expect(driver.queries).toHaveLength(1);

    finishFirstRun({ rows: [], numAffectedRows: 5n });
    await settle();
    expect(log).toHaveBeenCalledWith('Deleted 5 idempotency record(s) older than 24 hours.');

    await jest.advanceTimersByTimeAsync(HOUR);
    await settle();
    expect(driver.queries).toHaveLength(2);
    expect(log).toHaveBeenLastCalledWith('Deleted 1 idempotency record(s) older than 24 hours.');
  });
});
