import { createParamDecorator, HttpStatus, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException } from '../../common/problem/problem-details';

/** Header name as the contract writes it (`IdempotencyKeyRequired` in api/openapi.yaml 0.4.0). */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';

/** Length limits of the header (`minLength` / `maxLength`), also `ck_idempotency_key_length`. */
export const IDEMPOTENCY_KEY_MIN_LENGTH = 8;
export const IDEMPOTENCY_KEY_MAX_LENGTH = 64;

/**
 * The `Idempotency-Key` of a request (contract 0.4.0, "Errors" and `IdempotencyKeyRequired`):
 *
 * - missing, or sent without a value: `400 BAD_REQUEST`;
 * - shorter than 8 or longer than 64 characters: `400 VALIDATION_FAILED` with
 *   `errors[].field = "Idempotency-Key"`.
 *
 * The contract sets no character set, so any other value is accepted as it is. Node.js has
 * already removed surrounding whitespace and joined repeated headers with ", ".
 */
export function parseIdempotencyKey(value: string | string[] | undefined): string {
  const key = Array.isArray(value) ? value.join(', ') : value;
  if (key === undefined || key === '') {
    throw new ProblemException(HttpStatus.BAD_REQUEST, ErrorCode.BAD_REQUEST, 'Bad request', {
      detail: `The ${IDEMPOTENCY_KEY_HEADER} header is required.`,
    });
  }
  if (key.length < IDEMPOTENCY_KEY_MIN_LENGTH || key.length > IDEMPOTENCY_KEY_MAX_LENGTH) {
    throw new ProblemException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, 'Bad request', {
      detail: 'One or more parameters are invalid.',
      errors: [
        {
          field: IDEMPOTENCY_KEY_HEADER,
          message: `${IDEMPOTENCY_KEY_HEADER} must be between ${IDEMPOTENCY_KEY_MIN_LENGTH} and ${IDEMPOTENCY_KEY_MAX_LENGTH} characters long`,
        },
      ],
    });
  }
  return key;
}

/** Factory of `@IdempotencyKey()`: reads and checks the header of the current HTTP request. */
export function idempotencyKeyFromContext(_data: unknown, context: ExecutionContext): string {
  const request = context.switchToHttp().getRequest<Request>();
  return parseIdempotencyKey(request.headers[IDEMPOTENCY_KEY_HEADER.toLowerCase()]);
}

/**
 * The checked `Idempotency-Key` header of a route that requires it (`POST /orders`). Guards
 * run first, so `401` and `403` come before a header error.
 */
export const IdempotencyKey = createParamDecorator(idempotencyKeyFromContext);
