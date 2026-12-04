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

/**
 * True when an error means the database is unreachable, judged only by its `code`
 * (or the codes inside an AggregateError, which Node.js raises when every address
 * of a host refuses the connection). The message text is never inspected.
 */
export function isDatabaseUnavailable(error: unknown): boolean {
  if (hasUnavailableCode(error)) {
    return true;
  }
  return error instanceof AggregateError && error.errors.some((inner) => hasUnavailableCode(inner));
}

/** The code that made `isDatabaseUnavailable` true, for logs. */
export function unavailableCodeOf(error: unknown): string | undefined {
  if (hasUnavailableCode(error)) {
    return codeOf(error);
  }
  if (error instanceof AggregateError) {
    return codeOf(error.errors.find((inner) => hasUnavailableCode(inner)));
  }
  return undefined;
}
