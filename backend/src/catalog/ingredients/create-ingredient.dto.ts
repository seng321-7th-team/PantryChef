import { IsIn, IsNumber, IsString, Min } from 'class-validator';
import { CharacterLength } from '../../common/validation/character-length';

/** `Unit` in api/openapi.yaml. Exact values only; no case or unit conversion. */
export const UNITS = ['g', 'ml', 'piece'] as const;
export type Unit = (typeof UNITS)[number];

/**
 * Body of `POST /ingredients` (`IngredientCreate` in api/openapi.yaml 0.2.1). All fields are
 * required. Values are validated as sent: names are not trimmed or case-folded (open in #135), and
 * a numeric string such as `"5"` is not turned into a number. Name uniqueness is checked by the
 * service, not here.
 */
export class CreateIngredientDto {
  @IsString()
  @CharacterLength(1, 100)
  name!: string;

  @IsIn(UNITS)
  unit!: Unit;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  lowStockThreshold!: number;
}
