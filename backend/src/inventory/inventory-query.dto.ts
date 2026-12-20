import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, NotContains } from 'class-validator';
import { PageQueryDto } from '../common/pagination/page-query.dto';
import { MaxCodePoints } from '../common/validation/character-length';
import { IsDateTime, toUtcDateTime } from '../common/validation/date-time';
import type { StockMovementType } from '../database/database.types';

/** Only the exact strings `true` and `false` become booleans; anything else fails `IsBoolean`. */
function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') {
    return true;
  }
  return value === 'false' ? false : value;
}

/** Path parameter `ingredientId` (`IngredientId` in api/openapi.yaml). */
export class IngredientIdParamDto {
  @IsUUID('all')
  ingredientId!: string;
}

/** Query of `GET /inventory`. */
export class ListInventoryQueryDto extends PageQueryDto {
  /** Case-insensitive part of the ingredient name. PostgreSQL text cannot hold a NUL character. */
  @IsOptional()
  @IsString()
  @MaxCodePoints(100)
  @NotContains('\0')
  search?: string;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  lowStock?: boolean;
}

export const STOCK_MOVEMENT_TYPES: readonly StockMovementType[] = ['RESERVE', 'RELEASE', 'CONSUME', 'ADJUSTMENT'];

/** Query of `GET /inventory/movements`. `from` later than `to` gives an empty page. */
export class ListStockMovementsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID('all')
  ingredientId?: string;

  @IsOptional()
  @IsUUID('all')
  orderId?: string;

  @IsOptional()
  @IsIn(STOCK_MOVEMENT_TYPES)
  type?: StockMovementType;

  /** Movements created at or after this time. */
  @IsOptional()
  @Transform(toUtcDateTime)
  @IsDateTime()
  from?: string;

  /** Movements created before this time. */
  @IsOptional()
  @Transform(toUtcDateTime)
  @IsDateTime()
  to?: string;
}
