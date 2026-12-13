import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Max, Min, NotContains } from 'class-validator';
import { CharacterLength } from '../../common/validation/character-length';

/**
 * Query values arrive as strings. Only plain digit strings become numbers; anything else (an empty
 * value, `1.5`, `1e2`, ` 2`, a repeated parameter) is left as it is, so `IsInt` rejects it instead of
 * it being coerced to 0, NaN or a default.
 *
 * Digit strings above `Number.MAX_SAFE_INTEGER` are left as strings too, so they are rejected rather
 * than rounded (`9007199254740993` would otherwise become `9007199254740992`). This is a technical
 * limit of JavaScript numbers, not a maximum from api/openapi.yaml.
 */
const toInteger = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return value;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : value;
};

/** Only the exact strings `true` and `false` become booleans; anything else fails `IsBoolean`. */
const toBoolean = ({ value }: { value: unknown }): unknown =>
  value === 'true' ? true : value === 'false' ? false : value;

/**
 * Query of `GET /ingredients` (api/openapi.yaml 0.3.0): the shared `Page`, `Size` and `Search`
 * parameters and the `active` filter. Defaults come from the contract and apply only when a
 * parameter is absent. Undeclared query parameters are dropped, not rejected (the parameter rule of
 * `ContractValidationPipe`).
 */
export class ListIngredientsQueryDto {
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
   * `Search`: case-insensitive match on the name (done by the query), at most 100 characters.
   * PostgreSQL text cannot hold a NUL character, so it is rejected here.
   */
  @IsOptional()
  @IsString()
  @CharacterLength(0, 100)
  @NotContains('\0')
  search?: string;

  /** Filter by active flag. Absent means active and inactive ingredients. */
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  active?: boolean;
}
