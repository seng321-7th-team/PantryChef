import { setTimeout as wait } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import type { IsolationLevel, Kysely, Transaction } from 'kysely';
import { ProblemException, serviceUnavailable } from '../common/problem/problem-details';
import type { Database } from './database.types';

/** Attempts per transaction, the first one included (ADR-004, S3-16 decision K6). */
export const MAX_TRANSACTION_ATTEMPTS = 3;

/** SQLSTATE `deadlock_detected` and `serialization_failure`: the whole transaction may be retried. */
export const RETRYABLE_SQLSTATES: ReadonlySet<string> = new Set(['40P01', '40001']);

/**
 * `detail` of the 503 after the last attempt. Every attempt was rolled back, so nothing was
 * committed (contract 0.3.0, `ServiceUnavailable`); the database itself may be fine.
 */
export const RETRIES_EXHAUSTED_DETAIL =
  'The transaction could not complete because of concurrent changes. Nothing was committed; retry after the Retry-After delay.';

/** The wait before attempt `n + 1` is a random value in [MIN, MAX] × n milliseconds. */
export const RETRY_DELAY_MIN_MS = 20;
export const RETRY_DELAY_MAX_MS = 80;

export interface TransactionOptions {
  /** Omitted: the server default (`read committed` on PostgreSQL). */
  isolationLevel?: IsolationLevel;
  /** `true` starts the transaction `READ ONLY`. */
  readOnly?: boolean;
  /** Waits between attempts. Tests pass a function that does not sleep. */
  sleep?: (milliseconds: number) => Promise<void>;
  /** Source of randomness for the wait, in [0, 1). Defaults to `Math.random`. */
  random?: () => number;
}

const logger = new Logger('Transaction');

/** The SQLSTATE of a retryable failure, or undefined for every other error. */
export function retryableSqlStateOf(error: unknown): string | undefined {
  if (error instanceof ProblemException || typeof error !== 'object' || error === null) {
    return undefined;
  }
  const { code } = error as { code?: unknown };
  return typeof code === 'string' && RETRYABLE_SQLSTATES.has(code) ? code : undefined;
}

/** Wait after failed attempt `attempt` (1-based): 20–80 ms × attempt. */
export function retryDelayMs(attempt: number, random: () => number = Math.random): number {
  const perAttempt = RETRY_DELAY_MIN_MS + random() * (RETRY_DELAY_MAX_MS - RETRY_DELAY_MIN_MS);
  return Math.round(perAttempt * attempt);
}

/**
 * Runs `work` in one transaction and commits it (ADR-004).
 *
 * A deadlock (`40P01`) or serialization failure (`40001`) rolls the transaction back and
 * runs the whole callback again, at most MAX_TRANSACTION_ATTEMPTS times in total, with a
 * random wait between attempts. When the last attempt fails the same way, it throws
 * `503 SERVICE_UNAVAILABLE` with `Retry-After` and RETRIES_EXHAUSTED_DETAIL.
 *
 * Every other error, including a ProblemException thrown by `work`, rolls back and is
 * rethrown at once. `work` must therefore be safe to run more than once: it must use only
 * `trx` and keep no state outside it.
 *
 * Logs name only the SQLSTATE and the attempt number, never request data.
 */
export async function runInTransaction<T>(
  db: Kysely<Database>,
  work: (trx: Transaction<Database>) => Promise<T>,
  options: TransactionOptions = {},
): Promise<T> {
  const sleep = options.sleep ?? ((milliseconds: number) => wait(milliseconds));

  for (let attempt = 1; ; attempt++) {
    let builder = db.transaction();
    if (options.isolationLevel !== undefined) {
      builder = builder.setIsolationLevel(options.isolationLevel);
    }
    if (options.readOnly === true) {
      builder = builder.setAccessMode('read only');
    }

    try {
      return await builder.execute(work);
    } catch (error) {
      const sqlState = retryableSqlStateOf(error);
      if (sqlState === undefined) {
        throw error;
      }
      if (attempt >= MAX_TRANSACTION_ATTEMPTS) {
        logger.warn(`Transaction failed with SQLSTATE ${sqlState} on attempt ${attempt} of ${MAX_TRANSACTION_ATTEMPTS}; giving up.`);
        throw serviceUnavailable(RETRIES_EXHAUSTED_DETAIL);
      }
      logger.warn(`Transaction failed with SQLSTATE ${sqlState} on attempt ${attempt} of ${MAX_TRANSACTION_ATTEMPTS}; retrying.`);
      await sleep(retryDelayMs(attempt, options.random));
    }
  }
}
