import { ValidateBy, type ValidationOptions } from 'class-validator';

/**
 * Number of characters as JSON Schema `minLength`/`maxLength` (and so api/openapi.yaml) count them:
 * Unicode code points. A supplementary character (a surrogate pair, such as most emoji) counts as 1,
 * and a variation selector (U+FE0E/U+FE0F) counts as a character of its own. This is also how
 * PostgreSQL `char_length` counts. The string is not trimmed or normalized.
 *
 * class-validator's MinLength/MaxLength use validator.js `isLength`, which counts a character plus
 * a following variation selector as 1, so they can accept a string the contract considers too long.
 */
export function characterCount(value: string): number {
  // String iteration yields code points, so a surrogate pair is one element.
  return [...value].length;
}

/** Validates that a string has between `min` and `max` characters, counted as in `characterCount`. */
export function CharacterLength(min: number, max: number, validationOptions?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'characterLength',
      constraints: [min, max],
      validator: {
        validate: (value: unknown): boolean => {
          if (typeof value !== 'string') return false;
          const count = characterCount(value);
          return count >= min && count <= max;
        },
        defaultMessage: (args) => `${args?.property ?? 'value'} must be between ${min} and ${max} characters`,
      },
    },
    validationOptions,
  );
}
