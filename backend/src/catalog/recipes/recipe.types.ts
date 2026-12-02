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

/** `RecipePage` in api/openapi.yaml. */
export type RecipePage = Page<Recipe>;
