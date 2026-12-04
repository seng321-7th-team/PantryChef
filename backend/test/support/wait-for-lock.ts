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
