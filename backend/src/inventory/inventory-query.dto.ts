import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, NotContains } from 'class-validator';
import { PageQueryDto } from '../common/pagination/page-query.dto';
import { MaxCodePoints } from './stock-adjustment-input.dto';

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
