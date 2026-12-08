import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, Min, NotContains } from 'class-validator';
import { CharacterLength } from '../../common/validation/character-length';

// The same query parsing as ListIngredientsQueryDto (#152); the helpers can move to a shared file
// once both are on develop.

/** Only plain digit strings within the safe integer range become numbers; anything else fails `IsInt`. */
const toInteger = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return value;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : value;
};

/** Only the exact strings `true` and `false` become booleans; anything else fails `IsBoolean`. */
const toBoolean = ({ value }: { value: unknown }): unknown =>
  value === 'true' ? true : value === 'false' ? false : value;

/**
 * Query of `GET /menu-items` (api/openapi.yaml): the shared `Page`, `Size` and `Search` parameters
 * and the `active` filter. Defaults apply only when a parameter is absent.
 */
export class ListMenuItemsQueryDto {
  /** `Page`: integer, minimum 1, default 1. */
  @Transform(toInteger)
  @IsInt()
  @Min(1)
  page: number = 1;

  /** `Size`: integer, 1–100, default 20. */
  @Transform(toInteger)
  @IsInt()
  @Min(1)
  @Max(100)
  size: number = 20;

  /**
   * `Search`: case-insensitive match on the name, at most 100 characters. Not trimmed.
   * PostgreSQL text cannot hold a NUL character, so it is rejected here.
   */
  @IsOptional()
  @IsString()
  @CharacterLength(0, 100)
  @NotContains('\0')
  search?: string;

  /** Filter by active flag. Absent means active and archived menu items. */
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  active?: boolean;
}
