import { Transform } from 'class-transformer';
import { IsBoolean, IsString, NotContains, ValidateIf } from 'class-validator';
import { CharacterLength } from '../../common/validation/character-length';
import { trimString } from './create-menu-item.dto';
import { IsPrice, IsWithinMaxPrice } from './price';

/**
 * Body of `PUT /menu-items/{menuItemId}` (`MenuItemUpdate` in api/openapi.yaml). Same field rules
 * as `CreateMenuItemDto`: the name is trimmed before the 1–100 length check (#135) and doesn't have
 * to be unique, and a NUL character in `name` or `description` is a `422` on the field. `name`,
 * `price` and `active` are required; `description` may be left out but not `null`. There is no
 * `recipe`: the recipe changes only through `PUT /recipes/{menuItemId}`, and any other field is
 * rejected with `422` by the validation pipe.
 */
export class UpdateMenuItemDto {
  @Transform(trimString)
  @IsString()
  @CharacterLength(1, 100)
  @NotContains('\0')
  name!: string;

  @ValidateIf((dto: UpdateMenuItemDto) => dto.description !== undefined)
  @IsString()
  @CharacterLength(0, 500)
  @NotContains('\0')
  description?: string;

  @IsPrice()
  @IsWithinMaxPrice()
  price!: number;

  /** `false` archives the item (`409 RESOURCE_IN_USE` while it is in an open order); `true` restores it. */
  @IsBoolean()
  active!: boolean;
}
