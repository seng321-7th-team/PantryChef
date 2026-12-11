import { createParamDecorator, HttpStatus, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ErrorCode } from '../../common/problem/error-code';
import { ProblemException, type FieldError } from '../../common/problem/problem-details';

/** Header name as the contract writes it (`IdempotencyKeyRequired` in api/openapi.yaml 0.4.0). */
export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';

/** `true` on a replayed response only (contract `IdempotentReplayed`). */
export const IDEMPOTENT_REPLAYED_HEADER = 'Idempotent-Replayed';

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
  const key = headerValue(value);
  if (key === undefined || key === '') {
    throw new ProblemException(HttpStatus.BAD_REQUEST, ErrorCode.BAD_REQUEST, 'Bad request', {
      detail: `The ${IDEMPOTENCY_KEY_HEADER} header is required.`,
    });
  }
  const error = idempotencyKeyError(key);
  if (error !== undefined) {
    throw invalidParameters([error]);
  }
  return key;
}

/** The header as Node.js would give it as one string: repeated headers joined with ", ". */
export function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value.join(', ') : value;
}

/**
 * The `errors[]` entry of a sent key outside 8–64 characters, or undefined for a valid key. For the
 * optional header of `PATCH /orders/{orderId}/status` (`IdempotencyKeyOptional`) an empty value is
 * sent, so it is checked here too (length 0).
 */
export function idempotencyKeyError(key: string): FieldError | undefined {
  if (key.length >= IDEMPOTENCY_KEY_MIN_LENGTH && key.length <= IDEMPOTENCY_KEY_MAX_LENGTH) {
    return undefined;
  }
  return {
    field: IDEMPOTENCY_KEY_HEADER,
    message: `${IDEMPOTENCY_KEY_HEADER} must be between ${IDEMPOTENCY_KEY_MIN_LENGTH} and ${IDEMPOTENCY_KEY_MAX_LENGTH} characters long`,
  };
}

/** `400 VALIDATION_FAILED` for invalid path, query or header parameters, as ContractValidationPipe answers. */
export function invalidParameters(errors: FieldError[]): ProblemException {
  return new ProblemException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, 'Bad request', {
    detail: 'One or more parameters are invalid.',
    errors,
  });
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
