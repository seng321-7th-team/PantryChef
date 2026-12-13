import { UnexpectedResponseError } from './errors';
import { createHttpClient, type HttpClientOptions } from './httpClient';
import { isPageEnvelope } from './inventoryService';
import { isRecipe, recipeSearchParams, type RecipesService } from './recipesService';
import type { Recipe, RecipeInput, RecipePage } from './types';

/**
 * `GET /recipes`, `GET /recipes/{menuItemId}`, `GET /recipes/{menuItemId}/versions` and
 * `PUT /recipes/{menuItemId}` through the shared client, so a session passes the same token, request
 * identity and 401 handling as for the other services. The page envelope is checked as for the
 * inventory reads. A `200` to `PUT` whose body isn't a recipe is an `UnexpectedResponseError` with
 * status 200, an unclear result: the version may have been published.
 */
export function createHttpRecipesService(options: HttpClientOptions): RecipesService {
  const { request } = createHttpClient(options);

  async function page(path: string, signal?: AbortSignal): Promise<RecipePage> {
    const body = await request<RecipePage>(path, { method: 'GET' }, signal);
    if (!isPageEnvelope(body)) throw new UnexpectedResponseError(200, 'Expected a page with items and page metadata');
    return body;
  }

  return {
    listRecipes(query, requestOptions) {
      return page(`/recipes?${recipeSearchParams(query).toString()}`, requestOptions?.signal);
    },
    async getRecipe(menuItemId, requestOptions) {
      const body = await request<Recipe>(`/recipes/${encodeURIComponent(menuItemId)}`, { method: 'GET' }, requestOptions?.signal);
      if (!isRecipe(body)) throw new UnexpectedResponseError(200, 'Expected a recipe');
      return body;
    },
    listRecipeVersions(menuItemId, query, requestOptions) {
      const params = new URLSearchParams({ page: String(query.page), size: String(query.size) });
      return page(`/recipes/${encodeURIComponent(menuItemId)}/versions?${params.toString()}`, requestOptions?.signal);
    },
    async replaceRecipe(menuItemId, input, requestOptions) {
      // Exactly the fields of RecipeInput; the server rejects undeclared ones with 422.
      const body: RecipeInput = { lines: input.lines.map((line) => ({ ingredientId: line.ingredientId, quantity: line.quantity })) };
      const saved = await request<Recipe>(
        `/recipes/${encodeURIComponent(menuItemId)}`,
        { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
        requestOptions?.signal,
      );
      if (!isRecipe(saved)) throw new UnexpectedResponseError(200, 'Expected the published recipe');
      return saved;
    },
  };
}
