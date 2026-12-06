import { Transform, type TransformFnParams } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  buildMessage,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateBy,
  type ValidationOptions,
} from 'class-validator';
import type { OrderStatus } from '../../database/database.types';
import type { OrderListQuery, OrderSort } from '../order.types';

/** `OrderStatus` enum in api/openapi.yaml. */
export const ORDER_STATUSES: readonly OrderStatus[] = ['PENDING', 'PREPARING', 'READY', 'CANCELLED'];

/** `sort` enum of `listOrders`. */
export const ORDER_SORTS: readonly OrderSort[] = ['createdAt', '-createdAt'];

/** Defaults and limits of the shared `Page` and `Size` parameters and of `sort`. */
export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_ORDER_SORT: OrderSort = '-createdAt';

/** Query values arrive as text: only a plain decimal integer becomes a number. */
export function toInteger({ value }: Pick<TransformFnParams, 'value'>): unknown {
  return typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;
}

/** `status=PENDING` arrives as a string, `status=PENDING&status=READY` as an array. */
export function toArray({ value }: Pick<TransformFnParams, 'value'>): unknown {
  return typeof value === 'string' ? [value] : value;
}

const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(\.\d+)?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  return month === 2 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[month - 1];
}

/**
 * An RFC 3339 `date-time` (the contract's `format: date-time`) as the same instant in UTC,
 * `YYYY-MM-DDTHH:MM:SS[.fraction]Z`, keeping every fractional digit. Undefined when the text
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

/**
 * Query of `GET /orders` (operationId listOrders, contract 0.3.0). An invalid value is
 * `400 VALIDATION_FAILED` with `errors[]`; parameters that are not declared here are dropped
 * (ContractValidationPipe). `from > to` is not an error: no order matches, so the page is
 * empty (S3-16 decision K11).
 */
export class ListOrdersQueryDto implements OrderListQuery {
  /** Page number, starting at 1. */
  @IsOptional()
  @Transform(toInteger)
  @IsInt()
  @Min(1)
  page: number = DEFAULT_PAGE;

  /** Orders per page, 1–100. */
  @IsOptional()
  @Transform(toInteger)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  size: number = DEFAULT_PAGE_SIZE;

  /** Repeatable (`status=PENDING&status=PREPARING`); no duplicates. Missing: every status. */
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(ORDER_STATUSES, { each: true })
  status?: OrderStatus[];

  /** `createdAt` oldest first, `-createdAt` newest first. */
  @IsOptional()
  @IsIn(ORDER_SORTS)
  sort: OrderSort = DEFAULT_ORDER_SORT;

  /** Only orders created by this user (`Order.createdBy.id`). */
  @IsOptional()
  @IsUUID()
  createdBy?: string;

  /** Orders created at or after this time. */
  @IsOptional()
  @Transform(toUtcDateTime)
  @IsDateTime()
  from?: string;

  /** Orders created before this time. */
  @IsOptional()
  @Transform(toUtcDateTime)
  @IsDateTime()
  to?: string;
}
