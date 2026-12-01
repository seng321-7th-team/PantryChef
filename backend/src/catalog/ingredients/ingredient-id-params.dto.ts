import { IsUUID } from 'class-validator';

/**
 * Path of `/ingredients/{ingredientId}` (`IngredientId` in api/openapi.yaml 0.2.1). The contract
 * says `format: uuid` without a version, so any UUID version is accepted.
 */
export class IngredientIdParamsDto {
  @IsUUID()
  ingredientId!: string;
}
