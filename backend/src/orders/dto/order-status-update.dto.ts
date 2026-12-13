import { IsIn, IsString, NotContains, registerDecorator, ValidateIf, type ValidationArguments } from 'class-validator';
import { MaxCodePoints } from '../../inventory/stock-adjustment-input.dto';
import type { OrderStatusTarget } from '../order-transitions';

/** `OrderStatusUpdate.status` in api/openapi.yaml 0.4.0. `PENDING` cannot be requested. */
export const ORDER_STATUS_TARGETS: readonly OrderStatusTarget[] = ['PREPARING', 'READY', 'CANCELLED'];

/** `OrderStatusUpdate.reason` limits, also `ck_orders_cancel_reason_length` (`char_length`). */
export const STATUS_REASON_MIN_LENGTH = 3;
export const STATUS_REASON_MAX_LENGTH = 500;

/** Optional properties may be left out, but not sent as `null`: the contract type is `string`. */
const isSent = (_body: object, value: unknown): boolean => value !== undefined;

/**
 * At least `min` characters, counted as Unicode code points like the contract's `minLength` and
 * PostgreSQL `char_length` (the counterpart of MaxCodePoints).
 */
export function MinCodePoints(min: number): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'minCodePoints',
      target: target.constructor,
      propertyName: propertyName as string,
      constraints: [min],
      validator: {
        validate: (value: unknown) => typeof value !== 'string' || [...value].length >= min,
        defaultMessage: (args?: ValidationArguments) => `${args?.property} must be at least ${min} characters`,
      },
    });
  };
}

/**
 * `OrderStatusUpdate` in api/openapi.yaml 0.4.0: the body of `PATCH /orders/{orderId}/status`.
 * Every failure, an unknown field included, is `422 VALIDATION_FAILED` with `errors[]`
 * (ContractValidationPipe), before the order is looked at.
 *
 * `reason` is optional here; a late cancellation without one is `422 CANCELLATION_REASON_REQUIRED`,
 * decided after the order's status is known. It is stored as sent (the contract does not trim it).
 * A NUL character, which PostgreSQL text cannot store, fails validation.
 */
export class OrderStatusUpdateDto {
  @IsIn(ORDER_STATUS_TARGETS)
  status!: OrderStatusTarget;

  @ValidateIf(isSent)
  @IsString()
  @MinCodePoints(STATUS_REASON_MIN_LENGTH)
  @MaxCodePoints(STATUS_REASON_MAX_LENGTH)
  @NotContains('\0')
  reason?: string;
}
