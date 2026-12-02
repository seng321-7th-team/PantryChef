import { Transform } from 'class-transformer';
import { IsIn, IsNumber, IsString, Min } from 'class-validator';
import { CharacterLength } from '../../common/validation/character-length';

/** JS `trim()` for strings; anything else is left as it is, so `IsString` still rejects it. */
const trimString = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);

/** `Unit` in api/openapi.yaml. Exact values only; no case or unit conversion. */
export const UNITS = ['g', 'ml', 'piece'] as const;
export type Unit = (typeof UNITS)[number];

/**
 * Body of `POST /ingredients` (`IngredientCreate` in api/openapi.yaml 0.2.1). All fields are
 * required. The name is trimmed with JS `trim()` before validation, as decided in #135 (the contract
 * wording is in #158). So the 1–100 length applies to the trimmed name, and a blank or spaces-only
 * name fails with `422 VALIDATION_FAILED`. Case is kept as sent (CR3-17 is open). A numeric string
 * such as `"5"` is not turned into a number. Name uniqueness is checked by the service, not here.
 */
export class CreateIngredientDto {
  @Transform(trimString)
  @IsString()
  @CharacterLength(1, 100)
  name!: string;

  @IsIn(UNITS)
  unit!: Unit;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  lowStockThreshold!: number;
}
