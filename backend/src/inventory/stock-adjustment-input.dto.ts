import {
  IsIn,
  IsNumber,
  IsString,
  IsUUID,
  NotContains,
  NotEquals,
  registerDecorator,
  ValidateIf,
  type ValidationArguments,
} from 'class-validator';
import type { StockAdjustmentReason } from '../database/database.types';

export const STOCK_ADJUSTMENT_REASONS: readonly StockAdjustmentReason[] = [
  'INITIAL_STOCK',
  'PURCHASE_RECEIVED',
  'PHYSICAL_COUNT_CORRECTION',
  'WASTE',
  'LATE_CANCELLATION_CORRECTION',
  'OTHER',
];

/** With reason `INITIAL_STOCK` the delta must be positive (`StockAdjustmentInput` in api/openapi.yaml). */
function PositiveForInitialStock(): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'positiveForInitialStock',
      target: target.constructor,
      propertyName: propertyName as string,
      validator: {
        validate: (value: unknown, args?: ValidationArguments) =>
          (args?.object as { reason?: unknown } | undefined)?.reason !== 'INITIAL_STOCK' ||
          typeof value !== 'number' ||
          value > 0,
        defaultMessage: () => 'quantityDelta must be positive when reason is INITIAL_STOCK',
      },
    });
  };
}

/**
 * At most `max` characters, counted as Unicode code points like PostgreSQL `varchar(n)`.
 * (class-validator's MaxLength counts some character sequences as one.)
 */
export function MaxCodePoints(max: number): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'maxCodePoints',
      target: target.constructor,
      propertyName: propertyName as string,
      constraints: [max],
      validator: {
        validate: (value: unknown) => typeof value !== 'string' || [...value].length <= max,
        defaultMessage: (args?: ValidationArguments) => `${args?.property} must be at most ${max} characters`,
      },
    });
  };
}

/** `StockAdjustmentInput` in api/openapi.yaml: the body of `POST /inventory/adjustments`. */
export class StockAdjustmentInputDto {
  @IsUUID('all')
  ingredientId!: string;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @NotEquals(0)
  @PositiveForInitialStock()
  quantityDelta!: number;

  @IsIn(STOCK_ADJUSTMENT_REASONS)
  reason!: StockAdjustmentReason;

  /** May be left out, but not `null` (the contract type is string). */
  @ValidateIf((_body, value) => value !== undefined)
  @IsString()
  @MaxCodePoints(500)
  @NotContains('\0')
  note?: string;
}
