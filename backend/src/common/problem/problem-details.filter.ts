import { randomUUID } from 'node:crypto';
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { isDatabaseUnavailable, unavailableCodeOf } from './database-unavailable';
import { ErrorCode, problemTypeFor } from './error-code';
import {
  PROBLEM_CONTENT_TYPE,
  ProblemDetails,
  ProblemException,
  serviceUnavailable,
} from './problem-details';

/**
 * Code and title used when an exception does not carry its own contract code
 * (framework exceptions such as an unknown route, or body-parser errors).
 * Feature code should throw ProblemException with the exact code from
 * api/openapi.yaml instead; those codes are never replaced.
 */
const DEFAULTS: Partial<Record<number, { code: ErrorCode; title: string }>> = {
  [HttpStatus.BAD_REQUEST]: { code: ErrorCode.BAD_REQUEST, title: 'Bad request' },
  [HttpStatus.UNAUTHORIZED]: { code: ErrorCode.UNAUTHENTICATED, title: 'Unauthenticated' },
  [HttpStatus.FORBIDDEN]: { code: ErrorCode.FORBIDDEN, title: 'Forbidden' },
  [HttpStatus.NOT_FOUND]: { code: ErrorCode.CLIENT_ERROR, title: 'Not found' },
  [HttpStatus.PAYLOAD_TOO_LARGE]: { code: ErrorCode.PAYLOAD_TOO_LARGE, title: 'Payload too large' },
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: {
    code: ErrorCode.UNSUPPORTED_MEDIA_TYPE,
    title: 'Unsupported media type',
  },
  [HttpStatus.UNPROCESSABLE_ENTITY]: {
    code: ErrorCode.VALIDATION_FAILED,
    title: 'Validation failed',
  },
  [HttpStatus.TOO_MANY_REQUESTS]: { code: ErrorCode.RATE_LIMITED, title: 'Too many requests' },
};

const INTERNAL_DETAIL = 'An unexpected error occurred. Quote the traceId when reporting it.';

/** Errors raised by Express middleware (for example body-parser) carry a client status. */
function clientErrorStatus(exception: unknown): number | undefined {
  if (typeof exception !== 'object' || exception === null) {
    return undefined;
  }
  const { status, expose } = exception as { status?: unknown; expose?: unknown };
  return typeof status === 'number' && status >= 400 && status < 500 && expose === true
    ? status
    : undefined;
}

function genericProblem(status: number, detail?: string): ProblemDetails {
  const known = DEFAULTS[status];
  const code = known?.code ?? (status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.CLIENT_ERROR);
  const title = known?.title ?? (status >= 500 ? 'Internal server error' : 'Request rejected');
  return {
    type: problemTypeFor(code),
    title,
    status,
    code,
    detail: status >= 500 ? INTERNAL_DETAIL : detail,
  };
}

/** The exception as a ProblemException when it maps to one with a `Retry-After`. */
function problemExceptionOf(exception: unknown): ProblemException | undefined {
  if (exception instanceof ProblemException) {
    return exception;
  }
  if (!(exception instanceof HttpException) && isDatabaseUnavailable(exception)) {
    return serviceUnavailable();
  }
  return undefined;
}

export function toProblem(exception: unknown): ProblemDetails {
  const problemException = problemExceptionOf(exception);
  if (problemException !== undefined) {
    return problemException.toProblem();
  }
  if (exception instanceof HttpException) {
    return genericProblem(exception.getStatus(), exception.message);
  }
  const clientStatus = clientErrorStatus(exception);
  if (clientStatus !== undefined) {
    return genericProblem(clientStatus, (exception as Error).message);
  }
  return genericProblem(HttpStatus.INTERNAL_SERVER_ERROR);
}

/** `Retry-After` header value in whole seconds (at least 1), if the exception asks for one. */
export function retryAfterOf(exception: unknown): string | undefined {
  const seconds = problemExceptionOf(exception)?.retryAfterSeconds;
  if (seconds === undefined || !Number.isFinite(seconds)) {
    return undefined;
  }
  return String(Math.max(1, Math.ceil(seconds)));
}

/** A Bearer credential: the scheme (case-insensitive, RFC 9110) followed by a token. */
const BEARER_CREDENTIAL = /^Bearer +\S/i;

/**
 * `WWW-Authenticate` challenge for a `401` (RFC 9110 §15.5.2, RFC 6750 §3). Bearer is the
 * only scheme the API accepts. A request that sent a Bearer token which was then rejected
 * (malformed, wrongly signed or expired, or its account no longer exists or is inactive)
 * gets `error="invalid_token"`; a request without one (no Authorization header, another
 * scheme) and `INVALID_CREDENTIALS` from `POST /auth/login`, which never checks a token,
 * get the bare challenge. No `error_description`: the Problem Details body explains it.
 */
export function wwwAuthenticateFor(code: ErrorCode, authorization: string | undefined): string {
  const sentBearerToken = authorization !== undefined && BEARER_CREDENTIAL.test(authorization);
  return code === ErrorCode.UNAUTHENTICATED && sentBearerToken ? 'Bearer error="invalid_token"' : 'Bearer';
}

/**
 * Global filter: every error leaves the API as application/problem+json (RFC 9457).
 * A `401` also carries `WWW-Authenticate` (see wwwAuthenticateFor).
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const traceId = randomUUID();
    const problem: ProblemDetails = {
      ...toProblem(exception),
      instance: request.originalUrl.split('?')[0],
      traceId,
    };

    if (problem.code === ErrorCode.SERVICE_UNAVAILABLE) {
      // Expected while PostgreSQL is down or restarting: no stack trace.
      const cause = unavailableCodeOf(exception);
      this.logger.warn(
        `${request.method} ${problem.instance} returned 503 SERVICE_UNAVAILABLE` +
          `${cause === undefined ? '' : ` (${cause})`} [traceId=${traceId}]`,
      );
    } else if (problem.status >= 500) {
      const stack = exception instanceof Error ? exception.stack : String(exception);
      this.logger.error(`${request.method} ${problem.instance} failed [traceId=${traceId}]`, stack);
    }

    const retryAfter = retryAfterOf(exception);
    if (retryAfter !== undefined) {
      response.setHeader('Retry-After', retryAfter);
    }
    if (problem.status === 401) {
      response.setHeader('WWW-Authenticate', wwwAuthenticateFor(problem.code, request.headers.authorization));
    }
    response.status(problem.status).type(PROBLEM_CONTENT_TYPE).json(problem);
  }
}
