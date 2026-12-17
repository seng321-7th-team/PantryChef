import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PageQueryDto } from '../common/pagination/page-query.dto';
import { IsDateTime, toUtcDateTime } from '../common/validation/date-time';
import type { AuditAction } from '../database/database.types';

/** `AuditAction` in api/openapi.yaml. */
export const AUDIT_ACTIONS: readonly AuditAction[] = [
  'ORDER_CANCELLED',
  'ORDER_LATE_CANCELLED',
  'STOCK_ADJUSTED',
  'RECIPE_UPDATED',
  'USER_PERMISSIONS_CHANGED',
  'USER_STATUS_CHANGED',
  'INGREDIENT_DEACTIVATED',
  'INGREDIENT_REACTIVATED',
];

/** Query of `GET /audit-logs`. `from` later than `to` gives an empty page. */
export class ListAuditLogsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(AUDIT_ACTIONS)
  action?: AuditAction;

  /** The affected order, ingredient, menu item or user. */
  @IsOptional()
  @IsUUID('all')
  entityId?: string;

  /** Entries at or after this time. */
  @IsOptional()
  @Transform(toUtcDateTime)
  @IsDateTime()
  from?: string;

  /** Entries before this time. */
  @IsOptional()
  @Transform(toUtcDateTime)
  @IsDateTime()
  to?: string;
}
