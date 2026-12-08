import { ApiProblemError } from '../errors';
import type { RequestOptions } from '../ordersService';
import type { ListRecipesQuery, ListRecipeVersionsQuery, RecipesService } from '../recipesService';
import type { Recipe, RecipePage } from '../types';
import { wait } from './wait';

export interface MockRecipesServiceOptions {
  /** Every version of every menu item; `current: true` marks the version used by new orders. */
  versions: Recipe[];
  latencyMs?: number;
}

function invalidSize(query: { page: number; size: number }): ApiProblemError | null {
  if (Number.isInteger(query.page) && query.page >= 1 && Number.isInteger(query.size) && query.size >= 1 && query.size <= 100) {
    return null;
  }
  return new ApiProblemError(400, {
    type: 'about:blank',
    title: 'Validation failed',
    status: 400,
    code: 'VALIDATION_FAILED',
    errors: [{ field: 'size', message: 'page must be at least 1 and size between 1 and 100' }],
  });
}

function notFound(menuItemId: string): ApiProblemError {
  return new ApiProblemError(404, {
    type: 'about:blank',
    title: 'Resource not found',
    status: 404,
    code: 'RESOURCE_NOT_FOUND',
    detail: `No recipe for menu item ${menuItemId}.`,
  });
}

function pageOf(rows: Recipe[], query: { page: number; size: number }): RecipePage {
  const start = (query.page - 1) * query.size;
  return {
    items: structuredClone(rows.slice(start, start + query.size)),
    page: { number: query.page, size: query.size, totalItems: rows.length, totalPages: Math.ceil(rows.length / query.size) },
  };
}

/**
 * In-memory stand-in for the recipe reads. `GET /recipes` returns the current versions in the given
 * order and applies `ingredientId`; versions are returned newest first. It doesn't model menu
 * items, `PUT /recipes` or roles, and its answers are not evidence of the real API.
 */
export function createMockRecipesService(options: MockRecipesServiceOptions): RecipesService {
  const versions = structuredClone(options.versions);
  const latency = options.latencyMs ?? 0;
  const current = () => versions.filter((recipe) => recipe.current);

  return {
    async listRecipes(query: ListRecipesQuery, requestOptions?: RequestOptions) {
      await wait(latency, requestOptions?.signal);
      const invalid = invalidSize(query);
      if (invalid) throw invalid;
      const rows = current().filter(
        (recipe) => query.ingredientId === undefined || recipe.lines.some((line) => line.ingredientId === query.ingredientId),
      );
      return pageOf(rows, query);
    },
    async getRecipe(menuItemId: string, requestOptions?: RequestOptions) {
      await wait(latency, requestOptions?.signal);
      const recipe = current().find((entry) => entry.menuItemId === menuItemId);
      if (!recipe) throw notFound(menuItemId);
      return structuredClone(recipe);
    },
    async listRecipeVersions(menuItemId: string, query: ListRecipeVersionsQuery, requestOptions?: RequestOptions) {
      await wait(latency, requestOptions?.signal);
      const invalid = invalidSize(query);
      if (invalid) throw invalid;
      const rows = versions.filter((entry) => entry.menuItemId === menuItemId).sort((a, b) => b.version - a.version);
      if (rows.length === 0) throw notFound(menuItemId);
      return pageOf(rows, query);
    },
  };
}
