import { Transform, type TransformFnParams } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { IsDateTime, toUtcDateTime } from '../../common/validation/date-time';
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
