import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { Request } from 'express';
import type { FieldError } from '../common/problem/problem-details';
import { toFieldErrors } from '../common/validation/validation';
import { OrderIdParamDto } from './dto/order-id-param.dto';
import { headerValue, IDEMPOTENCY_KEY_HEADER, idempotencyKeyError, invalidParameters } from './idempotency/idempotency-key.decorator';

/** The checked parameters of `PATCH /orders/{orderId}/status`. */
export interface OrderStatusParams {
  orderId: string;
  /** The optional `Idempotency-Key` (`IdempotencyKeyOptional`); absent when the header was not sent. */
  idempotencyKey?: string;
}

/**
 * Checks the path parameter and the optional header of `PATCH /orders/{orderId}/status` together
 * (contract 0.4.0, error precedence step 2, `BadRequest`):
 *
 * - `orderId` that is not a UUID: `errors[].field = "orderId"`, with the same rule and message as
 *   `GET /orders/{orderId}` (OrderIdParamDto);
 * - a sent `Idempotency-Key` outside 8–64 characters, an empty one included:
 *   `errors[].field = "Idempotency-Key"`.
 *
 * Either one is `400 VALIDATION_FAILED`, and `errors[]` names each invalid parameter. The check is
 * synchronous, so it always answers before the body's validation (`422`), which runs in a pipe.
 */
export function parseOrderStatusParams(orderId: unknown, idempotencyKey: string | string[] | undefined): OrderStatusParams {
  const params = plainToInstance(OrderIdParamDto, { orderId });
  const errors: FieldError[] = toFieldErrors(validateSync(params));
  const key = headerValue(idempotencyKey);
  const keyError = key === undefined ? undefined : idempotencyKeyError(key);
  if (keyError !== undefined) {
    errors.push(keyError);
  }
  if (errors.length > 0) {
    throw invalidParameters(errors);
  }
  return key === undefined ? { orderId: params.orderId } : { orderId: params.orderId, idempotencyKey: key };
}

/** Factory of `@OrderStatusRequestParams()`: reads the current HTTP request. */
export function orderStatusParamsFromContext(_data: unknown, context: ExecutionContext): OrderStatusParams {
  const request = context.switchToHttp().getRequest<Request>();
  return parseOrderStatusParams(request.params.orderId, request.headers[IDEMPOTENCY_KEY_HEADER.toLowerCase()]);
}

/**
 * `orderId` and the optional `Idempotency-Key` of `PATCH /orders/{orderId}/status`, checked
 * (parseOrderStatusParams). Guards run first, so `401` comes before a parameter error.
 */
export const OrderStatusRequestParams = createParamDecorator(orderStatusParamsFromContext);
