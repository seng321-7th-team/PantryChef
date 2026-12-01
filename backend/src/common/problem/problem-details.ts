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
