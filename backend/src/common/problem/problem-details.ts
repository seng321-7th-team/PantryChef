import { HttpException } from '@nestjs/common';
import { ErrorCode, problemTypeFor } from './error-code';

export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/** `FieldError` in api/openapi.yaml. */
export interface FieldError {
  field: string;
  message: string;
}

/** RFC 9457 Problem Details with the PantryChef extensions (`Problem` in api/openapi.yaml). */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: ErrorCode;
  detail?: string;
  instance?: string;
  traceId?: string;
  errors?: FieldError[];
  /** Other contract extensions, for example `shortages` for `INSUFFICIENT_STOCK`. */
  [extension: string]: unknown;
}

export interface ProblemOptions {
  detail?: string;
  errors?: FieldError[];
  extensions?: Record<string, unknown>;
  /**
   * Sent as the `Retry-After` header (whole seconds, at least 1), for example
   * with `503 SERVICE_UNAVAILABLE` or `429 RATE_LIMITED`. Not part of the body.
   */
  retryAfterSeconds?: number;
}

/**
 * Throw this from any module to return a specific contract error, for example
 * `throw new ProblemException(409, ErrorCode.INVALID_STATUS_TRANSITION, 'Invalid status transition', { detail })`.
 * The global ProblemDetailsFilter adds `type`, `instance` and `traceId`.
 */
export class ProblemException extends HttpException {
  constructor(
    status: number,
    readonly code: ErrorCode,
    readonly title: string,
    readonly problemOptions: ProblemOptions = {},
  ) {
    super(problemOptions.detail ?? title, status);
    this.name = 'ProblemException';
  }

  get retryAfterSeconds(): number | undefined {
    return this.problemOptions.retryAfterSeconds;
  }

  toProblem(): ProblemDetails {
    const { detail, errors, extensions } = this.problemOptions;
    return {
      ...extensions,
      type: problemTypeFor(this.code),
      title: this.title,
      status: this.getStatus(),
      code: this.code,
      ...(detail !== undefined && { detail }),
      ...(errors !== undefined && { errors }),
    };
  }
}

/** `Retry-After` value for `503 SERVICE_UNAVAILABLE`. */
export const SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS = 5;

const SERVICE_UNAVAILABLE_DETAIL =
  'The database is unavailable. Nothing was committed; retry after the Retry-After delay.';

/**
 * `503 SERVICE_UNAVAILABLE` with `Retry-After` (contract `ServiceUnavailable`). The global
 * filter returns it on its own when the database is unreachable; throw it yourself when a
 * transaction still fails after its bounded deadlock or serialization retries (ADR-004).
 */
export function serviceUnavailable(
  detail = SERVICE_UNAVAILABLE_DETAIL,
  retryAfterSeconds = SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS,
): ProblemException {
  return new ProblemException(503, ErrorCode.SERVICE_UNAVAILABLE, 'Service unavailable', {
    detail,
    retryAfterSeconds,
  });
}
