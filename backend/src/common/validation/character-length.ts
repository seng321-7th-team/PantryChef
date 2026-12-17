import { registerDecorator, ValidateBy, type ValidationArguments, type ValidationOptions } from 'class-validator';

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

/**
 * At most `max` characters, counted as in `characterCount`, like the contract's `maxLength` and
 * PostgreSQL `varchar(n)`. A value that is not a string passes; `IsString` reports it.
 */
export function MaxCodePoints(max: number): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'maxCodePoints',
      target: target.constructor,
      propertyName: propertyName as string,
      constraints: [max],
      validator: {
        validate: (value: unknown) => typeof value !== 'string' || characterCount(value) <= max,
        defaultMessage: (args?: ValidationArguments) => `${args?.property} must be at most ${max} characters`,
      },
    });
  };
}

/**
 * At least `min` characters, counted as in `characterCount`, like the contract's `minLength` and
 * PostgreSQL `char_length`. A value that is not a string passes; `IsString` reports it.
 */
export function MinCodePoints(min: number): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'minCodePoints',
      target: target.constructor,
      propertyName: propertyName as string,
      constraints: [min],
      validator: {
        validate: (value: unknown) => typeof value !== 'string' || characterCount(value) >= min,
        defaultMessage: (args?: ValidationArguments) => `${args?.property} must be at least ${min} characters`,
      },
    });
  };
}
