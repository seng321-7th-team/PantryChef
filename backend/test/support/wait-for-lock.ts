import { setTimeout as delay } from 'node:timers/promises';
import { sql, type QueryExecutorProvider } from 'kysely';

/** The server process id of the connection behind `executor`, for example a ControlledTransaction. */
export async function backendPid(executor: QueryExecutorProvider): Promise<number> {
  const { rows } = await sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`.execute(executor);
  return rows[0].pid;
}

export interface WaitForLockOptions {
  /** The statement that should be blocked. If it settles first, waiting fails at once. */
  pending?: Promise<unknown>;
  /** Upper limit for the whole wait. */
  timeoutMs?: number;
  /** Pause between two looks at pg_stat_activity. */
  intervalMs?: number;
}

/**
 * Barrier for concurrency tests: resolves once server process `pid` is waiting for a lock, as
 * PostgreSQL itself reports it (`pg_stat_activity.wait_event_type = 'Lock'`), and returns the
 * `wait_event` (for example `transactionid`). It polls with `observer`, a connection that is not
 * blocked. It never assumes that a fixed sleep was long enough: it fails if the time limit
 * passes, or if `pending` settles before the lock wait was seen.
 */
export async function waitUntilWaitingForLock(
  observer: QueryExecutorProvider,
  pid: number,
  { pending, timeoutMs = 10_000, intervalMs = 10 }: WaitForLockOptions = {},
): Promise<string> {
  let settled = false;
  pending?.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { rows } = await sql<{ wait_event_type: string | null; wait_event: string | null }>`
      SELECT wait_event_type, wait_event FROM pg_stat_activity WHERE pid = ${pid}`.execute(observer);
    if (rows[0]?.wait_event_type === 'Lock') {
      return rows[0].wait_event ?? '';
    }
    if (settled) {
      throw new Error(`The statement of server process ${pid} finished before it waited for a lock.`);
    }
    if (Date.now() >= deadline) {
      throw new Error(`Server process ${pid} did not wait for a lock within ${timeoutMs} ms.`);
    }
    await delay(intervalMs);
  }
}

export interface WaitForLockWaitersOptions {
  /** Statements that should be among the blocked ones. If one settles first, waiting fails at once. */
  pending?: readonly Promise<unknown>[];
  /** Upper limit for the whole wait. */
  timeoutMs?: number;
  /** Pause between two looks at pg_stat_activity. */
  intervalMs?: number;
}

/**
 * Barrier for requests whose server process ids the test does not know, for example those of an
 * application's pool: resolves once at least `count` connections with this `application_name`
 * wait for a lock, as PostgreSQL reports it (`pg_stat_activity.wait_event_type = 'Lock'`), and
 * returns how many do. Give the pool an `application_name` of its own, so other test files that
 * run at the same time are never counted. Like `waitUntilWaitingForLock`, it never relies on a
 * fixed sleep: it fails when the time limit passes or when one of `pending` settles first.
 */
export async function waitUntilLockWaiters(
  observer: QueryExecutorProvider,
  applicationName: string,
  count: number,
  { pending = [], timeoutMs = 10_000, intervalMs = 10 }: WaitForLockWaitersOptions = {},
): Promise<number> {
  let settled = false;
  for (const promise of pending) {
    promise.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
  }
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { rows } = await sql<{ waiting: number }>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE application_name = ${applicationName} AND wait_event_type = 'Lock'`.execute(observer);
    const waiting = rows[0]?.waiting ?? 0;
    if (waiting >= count) {
      return waiting;
    }
    if (settled) {
      throw new Error(`A statement finished before ${count} connections of ${applicationName} waited for a lock (${waiting} did).`);
    }
    if (Date.now() >= deadline) {
      throw new Error(`Only ${waiting} of ${count} connections of ${applicationName} waited for a lock within ${timeoutMs} ms.`);
    }
    await delay(intervalMs);
  }
}
