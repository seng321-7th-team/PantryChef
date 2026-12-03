import type { Unit } from '../../database/database.types';
import type { Page } from '../../common/pagination/page';

/** Input of the recipe service; `RecipeInputDto` after validation. */
export interface RecipeInput {
  lines: ReadonlyArray<{ ingredientId: string; quantity: number }>;
}

/** `UserSummary` in api/openapi.yaml. */
export interface UserSummary {
  id: string;
  username: string;
  fullName: string;
}

/** `RecipeLine` in api/openapi.yaml. */
export interface RecipeLine {
  ingredientId: string;
  ingredientName: string;
  unit: Unit;
  quantity: number;
}

/** `Recipe` in api/openapi.yaml. */
export interface Recipe {
  menuItemId: string;
  menuItemName: string;
  version: number;
  current: boolean;
  updatedBy: UserSummary;
  lines: RecipeLine[];
  updatedAt: string;
}

/** The current recipe of an ordered menu item, for the order transaction (S3-16). */
export interface OrderRecipe {
  version: number;
  /** In ascending ingredient id order. `quantity` is the exact `numeric` value as text. */
  lines: Array<{ ingredientId: string; quantity: string }>;
}

/** `RecipePage` in api/openapi.yaml. */
export type RecipePage = Page<Recipe>;
