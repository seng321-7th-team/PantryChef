import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDefined, IsString, NotContains, ValidateIf, ValidateNested } from 'class-validator';
import { CharacterLength } from '../../common/validation/character-length';
import { RecipeInputDto } from '../recipes/recipe-input.dto';
import { IsPrice, IsWithinMaxPrice } from './price';

/** JS `trim()` for strings; anything else is left as it is, so `IsString` still rejects it. */
export const trimString = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);

/** Validates an optional field only when it is present: leaving it out is fine, `null` is not. */
const present =
  (field: 'description' | 'active') =>
  (dto: CreateMenuItemDto): boolean =>
    dto[field] !== undefined;

/**
 * Body of `POST /menu-items` (`MenuItemCreate` in api/openapi.yaml). The name is trimmed with JS
 * `trim()` before validation, as decided in #135 for ingredient and menu item names (the contract
 * wording is in #158, 0.3.0), so the 1–100 length applies to the trimmed name and a blank name is
 * `422 VALIDATION_FAILED`. Names don't have to be unique. The description is kept as sent.
 *
 * `description` and `active` may be left out, but the contract types aren't nullable, so `null`
 * is rejected. `recipe` is required: `@IsDefined()` is needed because `@ValidateNested()` alone
 * lets a missing value through. Errors inside it are reported as `recipe.lines`, …
 *
 * PostgreSQL text can't hold a NUL character, so a NUL in `name` or `description` is a `422` on
 * the field instead of a failed insert.
 */
export class CreateMenuItemDto {
  @Transform(trimString)
  @IsString()
  @CharacterLength(1, 100)
  @NotContains('\0')
  name!: string;

  @ValidateIf(present('description'))
  @IsString()
  @CharacterLength(0, 500)
  @NotContains('\0')
  description?: string;

  /**
   * `minimum: 0`, `multipleOf: 0.01` (see `isPrice`), and at most 9999999999.99, the largest
   * `numeric(12,2)` value (#175; the contract maximum is planned for 0.4.0).
   */
  @IsPrice()
  @IsWithinMaxPrice()
  price!: number;

  /** Default `true` (applied by the service). */
  @ValidateIf(present('active'))
  @IsBoolean()
  active?: boolean;

  @IsDefined()
  @ValidateNested()
  @Type(() => RecipeInputDto)
  recipe!: RecipeInputDto;
}
