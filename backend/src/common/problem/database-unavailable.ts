/**
 * Node.js network error codes that mean the database server cannot be reached.
 * `pg` passes them through unchanged on the error it rejects with.
 */
const NETWORK_ERROR_CODES: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'ECONNRESET',
  'EHOSTUNREACH',
  'EAI_AGAIN',
]);

/**
 * PostgreSQL SQLSTATE codes for a server that is shutting down or not accepting
 * connections yet: admin_shutdown, crash_shutdown, cannot_connect_now.
 */
const SERVER_UNAVAILABLE_SQLSTATES: ReadonlySet<string> = new Set(['57P01', '57P02', '57P03']);

/** SQLSTATE class 08: connection exception. */
const CONNECTION_EXCEPTION_CLASS = /^08[0-9A-Z]{3}$/;

/**
 * Messages of the two errors pg-pool raises when no connection is ready within
 * `connectionTimeoutMillis`. They carry no `code`, so they are matched by their exact
 * text in the installed pg-pool (3.14.0, with pg 8.23.1):
 * - every client is in use and none was released in time;
 * - a new connection did not complete in time (the driver's error is its `cause`).
 * `pg-pool-timeout.spec.ts` raises both from the installed pg-pool, so an upgrade that
 * rewords them fails that test instead of turning them back into 500s.
 */
const POOL_TIMEOUT_MESSAGES: ReadonlySet<string> = new Set([
  'timeout exceeded when trying to connect',
  'Connection terminated due to connection timeout',
]);

function codeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const { code } = error as { code?: unknown };
  return typeof code === 'string' ? code : undefined;
}

function hasUnavailableCode(error: unknown): boolean {
  const code = codeOf(error);
  return (
    code !== undefined &&
    (NETWORK_ERROR_CODES.has(code) ||
      SERVER_UNAVAILABLE_SQLSTATES.has(code) ||
      CONNECTION_EXCEPTION_CLASS.test(code))
  );
}

function isPoolTimeout(error: unknown): boolean {
  return error instanceof Error && POOL_TIMEOUT_MESSAGES.has(error.message);
}

/**
 * True when an error means the database is unreachable: by its `code` (or the codes
 * inside an AggregateError, which Node.js raises when every address of a host refuses
 * the connection), or, for the two pg-pool connection timeouts that have no code, by
 * their exact message. No other message text is inspected.
 */
export function isDatabaseUnavailable(error: unknown): boolean {
  if (hasUnavailableCode(error) || isPoolTimeout(error)) {
    return true;
  }
  return error instanceof AggregateError && error.errors.some((inner) => hasUnavailableCode(inner));
}

/** The log label for the two pg-pool connection timeouts, which have no code of their own. */
export const POOL_TIMEOUT = 'POOL_TIMEOUT';

/**
 * What made `isDatabaseUnavailable` true, for logs only: the error's code, or POOL_TIMEOUT for
 * a pg-pool connection timeout. It never reaches the response body.
 */
export function unavailableCodeOf(error: unknown): string | undefined {
  if (hasUnavailableCode(error)) {
    return codeOf(error);
  }
  if (isPoolTimeout(error)) {
    return POOL_TIMEOUT;
  }
  if (error instanceof AggregateError) {
    return codeOf(error.errors.find((inner) => hasUnavailableCode(inner)));
  }
  return undefined;
}
