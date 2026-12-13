import type { RequestOptions } from './ordersService';
import type { Recipe, RecipeInput, RecipePage } from './types';

/** Query of `GET /recipes`: the current version of each menu item's recipe. */
export interface ListRecipesQuery {
  page: number;
  size: number;
  /** Only recipes that use this ingredient. */
  ingredientId?: string;
}

/** Query of `GET /recipes/{menuItemId}/versions` (newest version first). */
export interface ListRecipeVersionsQuery {
  page: number;
  size: number;
}

/**
 * Recipes of the manager's Recipes screen: the reads and `PUT /recipes/{menuItemId}`.
 * Implementations: HTTP adapter and in-memory mock.
 */
export interface RecipesService {
  listRecipes(query: ListRecipesQuery, options?: RequestOptions): Promise<RecipePage>;
  getRecipe(menuItemId: string, options?: RequestOptions): Promise<Recipe>;
  listRecipeVersions(menuItemId: string, query: ListRecipeVersionsQuery, options?: RequestOptions): Promise<RecipePage>;
  /**
   * `PUT /recipes/{menuItemId}` (MANAGER): publishes a new version with exactly these lines and
   * returns it (`200`, `Recipe`). Rejects with the errors of `./errors`.
   */
  replaceRecipe(menuItemId: string, input: RecipeInput, options?: RequestOptions): Promise<Recipe>;
}

/** Only the parameters that are set, in contract order. */
export function recipeSearchParams(query: ListRecipesQuery): URLSearchParams {
  const params = new URLSearchParams({ page: String(query.page), size: String(query.size) });
  if (query.ingredientId !== undefined) params.set('ingredientId', query.ingredientId);
  return params;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The fields the screen relies on: `menuItemId`, `menuItemName`, `version` and an array of `lines`.
 * The fields of each line are not checked here.
 */
export function isRecipe(value: unknown): value is Recipe {
  return (
    isRecord(value) &&
    typeof value.menuItemId === 'string' &&
    typeof value.menuItemName === 'string' &&
    Number.isInteger(value.version) &&
    Array.isArray(value.lines)
  );
}
