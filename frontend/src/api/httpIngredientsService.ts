import { UnexpectedResponseError } from './errors';
import { createHttpClient, type HttpClientOptions } from './httpClient';
import type { IngredientsService } from './ingredientsService';
import type { RequestOptions } from './ordersService';
import type { Ingredient, IngredientCreate, IngredientUpdate } from './types';

const UNITS: ReadonlySet<string> = new Set(['g', 'ml', 'piece']);

/** The fields of `Ingredient` (contract 0.3.0) that the screens use. */
function isIngredient(value: unknown): value is Ingredient {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.unit === 'string' &&
    UNITS.has(item.unit) &&
    typeof item.lowStockThreshold === 'number' &&
    typeof item.active === 'boolean'
  );
}

/**
 * `POST /ingredients`, `PUT` and `DELETE /ingredients/{ingredientId}` (MANAGER) through the shared
 * client, so a session passes the same token, request identity and 401 handling as for the orders
 * service. None of them takes an Idempotency-Key in the contract.
 *
 * The body has exactly the three fields of `IngredientCreate`; the server trims the name and answers
 * `201` with the ingredient and its zero stock row. A `201` whose body isn't an ingredient is an
 * `UnexpectedResponseError` with status 201, which the form reports as "may have been created".
 */
export function createHttpIngredientsService(options: HttpClientOptions): IngredientsService {
  const { request } = createHttpClient(options);
  return {
    async createIngredient(input: IngredientCreate, requestOptions?: RequestOptions) {
      const body: IngredientCreate = { name: input.name, unit: input.unit, lowStockThreshold: input.lowStockThreshold };
      const created = await request<unknown>(
        '/ingredients',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
        requestOptions?.signal,
      );
      if (!isIngredient(created)) throw new UnexpectedResponseError(201, 'Expected the created ingredient');
      return created;
    },
    /** The body has exactly the four fields of `IngredientUpdate`; a `200` counts only with an ingredient. */
    async updateIngredient(ingredientId: string, input: IngredientUpdate, requestOptions?: RequestOptions) {
      const body: IngredientUpdate = {
        name: input.name,
        unit: input.unit,
        lowStockThreshold: input.lowStockThreshold,
        active: input.active,
      };
      const updated = await request<unknown>(
        `/ingredients/${encodeURIComponent(ingredientId)}`,
        { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
        requestOptions?.signal,
      );
      if (!isIngredient(updated)) throw new UnexpectedResponseError(200, 'Expected the updated ingredient');
      return updated;
    },
    /** `DELETE` answers `200` with the ingredient, not `204`; the body must show it inactive. */
    async deactivateIngredient(ingredientId: string, requestOptions?: RequestOptions) {
      const deactivated = await request<unknown>(`/ingredients/${encodeURIComponent(ingredientId)}`, { method: 'DELETE' }, requestOptions?.signal);
      if (!isIngredient(deactivated) || deactivated.active) {
        throw new UnexpectedResponseError(200, 'Expected the deactivated ingredient');
      }
      return deactivated;
    },
  };
}
