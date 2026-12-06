import type { TransformFnParams } from 'class-transformer';
import { buildMessage, ValidateBy, type ValidationOptions } from 'class-validator';

/**
 * RFC 3339 puts no limit on the fraction, so any length is accepted, but only its first nine
 * digits (nanoseconds) are captured and the rest are dropped. PostgreSQL keeps microseconds and
 * rounds a longer fraction itself, so digits after the ninth are far below what it stores; and
 * it rejects a very long input outright (22007).
 */
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:(\.\d{1,9})\d*)?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  return month === 2 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[month - 1];
}

/**
 * An RFC 3339 `date-time` (the contract's `format: date-time`) as the same instant in UTC,
 * `YYYY-MM-DDTHH:MM:SS[.fraction]Z`, keeping at most nine fractional digits. Undefined when the text
 * is not a date-time or names a day that does not exist. Leap seconds (`:60`) and instants
 * outside the years 0001–9999 are refused, because PostgreSQL would reject them.
 */
export function normalizeDateTime(value: string): string | undefined {
  const match = DATE_TIME.exec(value);
  if (match === null) {
    return undefined;
  }
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, fraction = '', sign] = match;
  const [year, month, day, hour, minute, second] = [yearText, monthText, dayText, hourText, minuteText, secondText].map(
    Number,
  );
  const offsetHour = Number(match[9] ?? '0');
  const offsetMinute = Number(match[10] ?? '0');
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month) ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 23 ||
    offsetMinute > 59
  ) {
    return undefined;
  }
  const offsetMinutes = sign === undefined ? 0 : (sign === '-' ? -1 : 1) * (offsetHour * 60 + offsetMinute);
  const instant = new Date(0);
  instant.setUTCFullYear(year, month - 1, day);
  instant.setUTCHours(hour, minute - offsetMinutes, second, 0);
  const utcYear = instant.getUTCFullYear();
  if (utcYear < 1 || utcYear > 9999) {
    return undefined;
  }
  return `${instant.toISOString().slice(0, 19)}${fraction}Z`;
}

/** A valid date-time becomes its UTC form; anything else is left for `@IsDateTime()` to reject. */
export function toUtcDateTime({ value }: Pick<TransformFnParams, 'value'>): unknown {
  return typeof value === 'string' ? (normalizeDateTime(value) ?? value) : value;
}

/** `format: date-time` (RFC 3339), checked with normalizeDateTime. */
export function IsDateTime(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isDateTime',
      validator: {
        validate: (value: unknown) => typeof value === 'string' && normalizeDateTime(value) !== undefined,
        defaultMessage: buildMessage(
          (eachPrefix) => `${eachPrefix}$property must be an RFC 3339 date-time, for example 2026-12-01T09:00:00Z`,
          options,
        ),
      },
    },
    options,
  );
}
