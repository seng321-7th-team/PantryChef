import { Transform } from 'class-transformer';
import { IsIn, IsNumber, IsString, Min, NotContains } from 'class-validator';
import { CharacterLength } from '../../common/validation/character-length';

/** JS `trim()` for strings; anything else is left as it is, so `IsString` still rejects it. */
const trimString = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);

/** `Unit` in api/openapi.yaml. Exact values only; no case or unit conversion. */
export const UNITS = ['g', 'ml', 'piece'] as const;
export type Unit = (typeof UNITS)[number];

/**
 * Body of `POST /ingredients` (`IngredientCreate` in api/openapi.yaml 0.3.0). All fields are
 * required, and a field the schema doesn't declare is `422 VALIDATION_FAILED` on that field
 * (`additionalProperties: false`; the body rule of `ContractValidationPipe`). The name is trimmed
 * with JS `trim()` before validation (#135), so the 1–100 length applies to the trimmed name, and a
 * blank or spaces-only name fails with `422 VALIDATION_FAILED`. Case is kept as sent. A numeric
 * string such as `"5"` is not turned into a number. Name uniqueness, which ignores letter case
 * (CR3-17), is checked by the service and the database, not here. PostgreSQL text can't hold a
 * NUL character, so a NUL in the name is `422` on `name` instead of a failed insert.
 */
export class CreateIngredientDto {
  @Transform(trimString)
  @IsString()
  @CharacterLength(1, 100)
  @NotContains('\0')
  name!: string;

  @IsIn(UNITS)
  unit!: Unit;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  lowStockThreshold!: number;
}
