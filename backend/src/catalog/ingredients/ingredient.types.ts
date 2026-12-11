import type { Page, PageRequest } from '../../common/pagination/page';
import type { Unit } from '../../database/database.types';

/** `Ingredient` in api/openapi.yaml. */
export interface Ingredient {
  id: string;
  name: string;
  unit: Unit;
  lowStockThreshold: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** `IngredientPage` in api/openapi.yaml. */
export type IngredientPage = Page<Ingredient>;

/** Input of `IngredientsService.createIngredient()`; `CreateIngredientDto` after validation. */
export interface IngredientCreateInput {
  name: string;
  unit: Unit;
  lowStockThreshold: number;
}

/** Input of `IngredientsService.updateIngredient()`; `UpdateIngredientDto` after validation. */
export interface IngredientUpdateInput extends IngredientCreateInput {
  /** `false` deactivates the ingredient, `true` reactivates it. */
  active: boolean;
}

/** One ingredient as `IngredientsService.getIngredientsForOrder()` returns it, for `POST /orders` (S3-16). */
export interface IngredientForOrder {
  name: string;
  unit: string;
  active: boolean;
}

/** Query of `GET /ingredients` after validation (`page` from 1, `size` 1–100). */
export interface IngredientListRequest extends PageRequest {
  /** Case-insensitive part of the name. Empty means no filter. */
  search?: string;
  /** Only ingredients with this `active` flag. */
  active?: boolean;
}
