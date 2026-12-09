import { UnexpectedResponseError } from './errors';
import { createHttpClient, type HttpClientOptions } from './httpClient';
import type { IngredientsService } from './ingredientsService';
import type { RequestOptions } from './ordersService';
import type { Ingredient, IngredientCreate } from './types';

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
 * `POST /ingredients` (contract 0.3.0, `createIngredient`; MANAGER) through the shared client, so a
 * session passes the same token, request identity and 401 handling as for the orders service.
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
  };
}
