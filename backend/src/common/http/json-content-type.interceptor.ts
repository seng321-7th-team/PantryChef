import { HttpStatus, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { ErrorCode } from '../problem/error-code';
import { ProblemException } from '../problem/problem-details';

/** Every POST, PUT and PATCH operation of api/openapi.yaml takes an `application/json` body. */
const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH']);

/** True for `application/json` in any letter case, with or without parameters such as `charset`. */
export function isJsonContentType(contentType: string): boolean {
  return contentType.split(';', 1)[0].trim().toLowerCase() === 'application/json';
}

/**
 * `415 UNSUPPORTED_MEDIA_TYPE` (`UnsupportedMediaType` in api/openapi.yaml) for a POST, PUT or PATCH
 * whose `Content-Type` is not `application/json`, so that a body in another format, such as a form
 * that Express would read, is never validated or used. Interceptors run after the guards, so `401`
 * and `403` come first, and before the pipes, so the media type is checked before the body. A
 * request without `Content-Type` is left to body validation (`422 VALIDATION_FAILED` for a missing
 * body). An `application/json` body in an unsupported charset is already `415` from the body parser.
 */
export class JsonContentTypeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const contentType = request.headers['content-type'];
    if (METHODS_WITH_BODY.has(request.method) && contentType !== undefined && !isJsonContentType(contentType)) {
      throw new ProblemException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, ErrorCode.UNSUPPORTED_MEDIA_TYPE, 'Unsupported media type', {
        detail: 'The request body must be application/json.',
      });
    }
    return next.handle();
  }
}
