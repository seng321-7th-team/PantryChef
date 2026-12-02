import { ValidateBy, type ValidationOptions } from 'class-validator';

/**
 * Decimal places of a finite number as written in its shortest JavaScript form, which is how the
 * JSON number arrived: `12.34` → 2, `1e-7` → 7, `1.5e-7` → 8, `1e21` → 0. Never throws.
 * (class-validator's `maxDecimalPlaces` throws for `1e-7`, because that form has no `.`.)
 */
export function decimalPlaces(value: number): number {
  const [mantissa, exponent = '0'] = value.toString().toLowerCase().split('e');
  const fraction = mantissa.split('.')[1] ?? '';
  return Math.max(0, fraction.length - Number(exponent));
}

/**
 * `price` of `MenuItemCreate` (api/openapi.yaml: `minimum: 0`, `multipleOf: 0.01`): a finite
 * number of at least 0 with at most two decimals. Checked before the insert, because
 * `numeric(12,2)` would round extra decimals without an error.
 */
export function isPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && decimalPlaces(value) <= 2;
}

export const PRICE_MESSAGE = 'price must be a number of at least 0 with at most two decimals';

/** `isPrice` as a class-validator decorator. A string such as `"5"` is not converted. */
export function IsPrice(validationOptions?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isPrice',
      validator: {
        validate: (value: unknown): boolean => isPrice(value),
        defaultMessage: () => PRICE_MESSAGE,
      },
    },
    validationOptions,
  );
}
