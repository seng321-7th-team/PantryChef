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
import { ErrorCode, problemTypeFor } from './error-code';
import { PROBLEM_CONTENT_TYPE, ProblemDetails, ProblemException } from './problem-details';

/**
 * Code and title used when an exception does not carry its own contract code
 * (framework exceptions such as an unknown route). Feature code should throw
 * ProblemException with the exact code from api/openapi.yaml instead.
 */
const DEFAULTS: Partial<Record<number, { code: ErrorCode; title: string }>> = {
  [HttpStatus.BAD_REQUEST]: { code: ErrorCode.VALIDATION_FAILED, title: 'Bad request' },
  [HttpStatus.UNAUTHORIZED]: { code: ErrorCode.UNAUTHENTICATED, title: 'Unauthenticated' },
  [HttpStatus.FORBIDDEN]: { code: ErrorCode.FORBIDDEN, title: 'Forbidden' },
  [HttpStatus.NOT_FOUND]: { code: ErrorCode.RESOURCE_NOT_FOUND, title: 'Resource not found' },
  [HttpStatus.UNPROCESSABLE_ENTITY]: {
    code: ErrorCode.VALIDATION_FAILED,
    title: 'Validation failed',
  },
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
  const code =
    known?.code ?? (status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.VALIDATION_FAILED);
  const title = known?.title ?? (status >= 500 ? 'Internal server error' : 'Request rejected');
  return {
    type: problemTypeFor(code),
    title,
    status,
    code,
    detail: status >= 500 ? INTERNAL_DETAIL : detail,
  };
}

export function toProblem(exception: unknown): ProblemDetails {
  if (exception instanceof ProblemException) {
    return exception.toProblem();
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

/** Global filter: every error leaves the API as application/problem+json (RFC 9457). */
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

    if (problem.status >= 500) {
      const stack = exception instanceof Error ? exception.stack : String(exception);
      this.logger.error(`${request.method} ${problem.instance} failed [traceId=${traceId}]`, stack);
    }

    response.status(problem.status).type(PROBLEM_CONTENT_TYPE).json(problem);
  }
}
