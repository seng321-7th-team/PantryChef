import type { RequestOptions } from './ordersService';
import type { Ingredient, IngredientCreate, IngredientUpdate } from './types';

/**
 * The ingredient operations that screens use. Implementations: the in-memory mock (create only) and
 * the HTTP adapter (`httpIngredientsService.ts`). A screen offers Edit and Deactivate only when the
 * service has both optional operations, so mock mode keeps them disabled.
 */
export interface IngredientsService {
  /** `POST /ingredients`. Rejects with the errors of `./errors` (for example `ApiProblemError`). */
  createIngredient(input: IngredientCreate, options?: RequestOptions): Promise<Ingredient>;
  /** `PUT /ingredients/{ingredientId}` (`200` with the ingredient). No Idempotency-Key in the contract. */
  updateIngredient?(ingredientId: string, input: IngredientUpdate, options?: RequestOptions): Promise<Ingredient>;
  /**
   * `DELETE /ingredients/{ingredientId}`: a soft delete that answers `200` with the ingredient
   * (`active: false`), also when it was already inactive. No Idempotency-Key in the contract.
   */
  deactivateIngredient?(ingredientId: string, options?: RequestOptions): Promise<Ingredient>;
}
