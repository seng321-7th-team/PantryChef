import { ApiProblemError } from '../errors';
import type { RequestOptions } from '../ordersService';
import type { ListRecipesQuery, ListRecipeVersionsQuery, RecipesService } from '../recipesService';
import type { FieldError, Recipe, RecipeInput, RecipePage, Unit, UserSummary } from '../types';
import { wait } from './wait';

/** An ingredient a new recipe version may use: active ones only (`422 INGREDIENT_INACTIVE` otherwise). */
export interface MockRecipeIngredient {
  id: string;
  name: string;
  unit: Unit;
  active: boolean;
}

export interface MockRecipesServiceOptions {
  /** Every version of every menu item; `current: true` marks the version used by new orders. */
  versions: Recipe[];
  /** Ingredients for `replaceRecipe`. Left out, every ingredient of `versions` counts as active. */
  ingredients?: MockRecipeIngredient[];
  /** Shown as `updatedBy` of a published version. */
  actor?: UserSummary;
  /** Client clock for `updatedAt` of a published version. */
  now?: () => Date;
  latencyMs?: number;
}

function validationFailed(errors: FieldError[]): ApiProblemError {
  return new ApiProblemError(422, {
    type: 'about:blank',
    title: 'Validation failed',
    status: 422,
    code: 'VALIDATION_FAILED',
    detail: 'One or more fields are invalid.',
    errors,
  });
}

/** The `RecipeInput` checks of the backend DTO: at least one line, positive quantities, each ingredient once. */
function inputErrors(input: RecipeInput): FieldError[] {
  const errors: FieldError[] = [];
  if (!Array.isArray(input.lines) || input.lines.length === 0) {
    return [{ field: 'lines', message: 'lines must contain at least 1 elements' }];
  }
  const seen = new Map<string, number>();
  input.lines.forEach((line, index) => {
    if (!(typeof line.quantity === 'number' && Number.isFinite(line.quantity) && line.quantity > 0)) {
      errors.push({ field: `lines[${index}].quantity`, message: 'quantity must be a positive number' });
    }
    const key = line.ingredientId.toLowerCase();
    const first = seen.get(key);
    if (first === undefined) seen.set(key, index);
    else errors.push({ field: 'lines', message: `each ingredientId may appear only once (lines[${index}] repeats lines[${first}])` });
  });
  return errors;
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
 * In-memory stand-in for the recipe endpoints. `GET /recipes` returns the current versions in the
 * given order and applies `ingredientId`; versions are returned newest first. `PUT /recipes`
 * checks the lines like the backend DTO, then rejects ingredients that are unknown or inactive
 * (`422 INGREDIENT_INACTIVE`) and publishes the next version. It doesn't check roles, and its
 * answers are not evidence of the real API.
 */
export function createMockRecipesService(options: MockRecipesServiceOptions): RecipesService {
  const versions = structuredClone(options.versions);
  const latency = options.latencyMs ?? 0;
  const now = options.now ?? (() => new Date());
  const current = () => versions.filter((recipe) => recipe.current);
  const ingredients = new Map<string, MockRecipeIngredient>();
  if (options.ingredients) {
    for (const ingredient of options.ingredients) ingredients.set(ingredient.id.toLowerCase(), ingredient);
  } else {
    for (const recipe of versions) {
      for (const line of recipe.lines) {
        ingredients.set(line.ingredientId.toLowerCase(), { id: line.ingredientId, name: line.ingredientName, unit: line.unit, active: true });
      }
    }
  }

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
    async replaceRecipe(menuItemId: string, input: RecipeInput, requestOptions?: RequestOptions) {
      await wait(latency, requestOptions?.signal);
      const errors = inputErrors(input);
      if (errors.length > 0) throw validationFailed(errors);
      const previous = versions.filter((entry) => entry.menuItemId === menuItemId);
      if (previous.length === 0) throw notFound(menuItemId);
      const rejected = input.lines.filter((line) => ingredients.get(line.ingredientId.toLowerCase())?.active !== true);
      if (rejected.length > 0) {
        throw new ApiProblemError(422, {
          type: 'about:blank',
          title: 'Ingredient inactive',
          status: 422,
          code: 'INGREDIENT_INACTIVE',
          detail: `A recipe can only use existing, active ingredients. Not usable: ${rejected.map((line) => line.ingredientId).join(', ')}.`,
        });
      }
      const last = previous.reduce((max, entry) => Math.max(max, entry.version), 0);
      for (const entry of previous) entry.current = false;
      const published: Recipe = {
        menuItemId: previous[0]!.menuItemId,
        menuItemName: previous[0]!.menuItemName,
        version: last + 1,
        current: true,
        ...(options.actor ? { updatedBy: options.actor } : {}),
        lines: input.lines.map((line) => {
          const ingredient = ingredients.get(line.ingredientId.toLowerCase())!;
          return { ingredientId: ingredient.id, ingredientName: ingredient.name, unit: ingredient.unit, quantity: line.quantity };
        }),
        updatedAt: now().toISOString(),
      };
      versions.push(published);
      return structuredClone(published);
    },
  };
}
