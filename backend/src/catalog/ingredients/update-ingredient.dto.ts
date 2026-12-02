import { IsBoolean } from 'class-validator';
import { CreateIngredientDto } from './create-ingredient.dto';

/**
 * Body of `PUT /ingredients/{ingredientId}` (`IngredientUpdate` in api/openapi.yaml 0.2.1). Same
 * fields and rules as `CreateIngredientDto`, including the name trim (#135), plus `active`, which is
 * required: `false` deactivates the ingredient and `true` reactivates it.
 */
export class UpdateIngredientDto extends CreateIngredientDto {
  @IsBoolean()
  active!: boolean;
}
