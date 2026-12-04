import { EventEmitter } from 'node:events';
import { ArgumentsHost, Logger } from '@nestjs/common';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool, type ClientBase } from 'pg';
import { isDatabaseUnavailable } from './database-unavailable';
import { ErrorCode } from './error-code';
import { ProblemDetailsFilter } from './problem-details.filter';

/** Short, so the tests are fast; the application uses CONNECTION_TIMEOUT_MS (5000). */
const TIMEOUT_MS = 20;

type ConnectCallback = (error?: Error) => void;

/**
 * A stand-in for pg.Client, so that the installed pg-pool runs its own timeout code
 * without a database. Like pg.Client it has `connection.stream`, which pg-pool destroys
 * when a new connection takes too long; that fails the pending connect, as in pg.
 */
function fakeClient(behaviour: 'connects' | 'hangs'): new () => ClientBase {
  class FakeClient extends EventEmitter {
    _queryable = true;
    _ending = false;
    private pendingConnect: ConnectCallback | undefined;

    readonly connection = {
      stream: {
        destroy: (): void => {
          const callback = this.pendingConnect;
          this.pendingConnect = undefined;
          callback?.(new Error('Connection terminated unexpectedly'));
        },
      },
    };

    connect(callback: ConnectCallback): void {
      if (behaviour === 'connects') {
        process.nextTick(() => callback());
      } else {
        this.pendingConnect = callback;
      }
    }

    end(callback?: () => void): void {
      this._ending = true;
      if (callback !== undefined) {
        process.nextTick(callback);
      }
    }
  }
  return FakeClient as unknown as new () => ClientBase;
}

/** Kysely over a real pg.Pool (and so the installed pg-pool), as in createKysely. */
function kyselyOver(pool: Pool): Kysely<Record<string, never>> {
  return new Kysely<Record<string, never>>({ dialect: new PostgresDialect({ pool }) });
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the query to fail');
}

/** What a query rejects with when every client is in use and none is released in time. */
async function poolExhaustedError(): Promise<unknown> {
  const pool = new Pool({ Client: fakeClient('connects'), max: 1, connectionTimeoutMillis: TIMEOUT_MS });
  const db = kyselyOver(pool);
  const held = await pool.connect();
  try {
    return await rejectionOf(sql`select 1`.execute(db));
  } finally {
    held.release();
    await db.destroy();
  }
}

/** What a query rejects with when a new connection does not complete in time. */
async function connectTimeoutError(): Promise<unknown> {
  const pool = new Pool({ Client: fakeClient('hangs'), max: 1, connectionTimeoutMillis: TIMEOUT_MS });
  const db = kyselyOver(pool);
  try {
    return await rejectionOf(sql`select 1`.execute(db));
  } finally {
    await db.destroy();
  }
}

const withCode = (code: string) => Object.assign(new Error('irrelevant'), { code });

describe('pg-pool connection timeouts (installed pg-pool, fake client, no database)', () => {
  it('rejects with a code-less "timeout exceeded" error when every client is in use', async () => {
    const error = await poolExhaustedError();

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ message: 'timeout exceeded when trying to connect' });
    expect(error).not.toHaveProperty('code');
    expect(isDatabaseUnavailable(error)).toBe(true);
  });

  it('rejects with a code-less "connection timeout" error, the driver error as its cause, when a new connection hangs', async () => {
    const error = await connectTimeoutError();

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      message: 'Connection terminated due to connection timeout',
      cause: expect.objectContaining({ message: 'Connection terminated unexpectedly' }) as unknown,
    });
    expect(error).not.toHaveProperty('code');
    expect(isDatabaseUnavailable(error)).toBe(true);
    expect(isDatabaseUnavailable((error as Error).cause)).toBe(false);
  });
});

describe('ProblemDetailsFilter for database errors', () => {
  function hostFor(url: string) {
    const response = {
      status: jest.fn().mockReturnThis(),
      type: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      setHeader: jest.fn().mockReturnThis(),
    };
    const request = { method: 'POST', originalUrl: url };
    const host = {
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    } as unknown as ArgumentsHost;
    return { host, response };
  }

  let logError: jest.SpyInstance;
  let logWarn: jest.SpyInstance;

  beforeEach(() => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    logWarn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['the pool is exhausted', poolExhaustedError, 'POOL_TIMEOUT'],
    ['a new connection times out', connectTimeoutError, 'POOL_TIMEOUT'],
    ['the server refuses the connection (ECONNREFUSED)', () => Promise.resolve(withCode('ECONNREFUSED')), 'ECONNREFUSED'],
    ['the server is shutting down (57P01)', () => Promise.resolve(withCode('57P01')), '57P01'],
    ['the connection fails (08006)', () => Promise.resolve(withCode('08006')), '08006'],
  ])('returns 503 SERVICE_UNAVAILABLE with Retry-After: 5 when %s', async (_name, produce, reason) => {
    const { host, response } = hostFor('/v1/orders');

    new ProblemDetailsFilter().catch(await produce(), host);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '5');
    expect(response.type).toHaveBeenCalledWith('application/problem+json');
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        type: '/problems/service-unavailable',
        status: 503,
        code: ErrorCode.SERVICE_UNAVAILABLE,
      }),
    );
    expect(logWarn).toHaveBeenCalledTimes(1);
    expect(logWarn).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^POST /v1/orders returned 503 SERVICE_UNAVAILABLE \\(${reason}\\) \\[traceId=`)),
    );
    // The reason is for the log only: the response body carries neither it nor the error message.
    const [[body]] = response.json.mock.calls as unknown[][];
    expect(JSON.stringify(body)).not.toMatch(/POOL_TIMEOUT|timeout exceeded|connection timeout/);
    expect(logError).not.toHaveBeenCalled();
  });

  it.each([
    ['an unrelated Error', new Error('relation "orders" does not exist')],
    ['the cause of a connection timeout on its own', new Error('Connection terminated unexpectedly')],
    ['a unique violation (23505)', withCode('23505')],
  ])('keeps 500 INTERNAL_ERROR without Retry-After for %s', (_name, error) => {
    const { host, response } = hostFor('/v1/orders');

    new ProblemDetailsFilter().catch(error, host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.setHeader).not.toHaveBeenCalled();
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: 500, code: ErrorCode.INTERNAL_ERROR }),
    );
    expect(logError).toHaveBeenCalledTimes(1);
    expect(logWarn).not.toHaveBeenCalled();
  });
});
