import { ApiProblemError, NetworkError } from '../errors';
import type { IngredientsService } from '../ingredientsService';
import type { RequestOptions } from '../ordersService';
import { randomUuid } from '../randomUuid';
import type { Ingredient, IngredientCreate, Problem } from '../types';
import { wait } from './wait';

// In-memory stand-in for POST /ingredients, so the New ingredient form can be used without a backend.
// Field values are not checked: input validation is S3-05 (client) and the API (server). It applies
// only the name rule decided in #135 (contract text proposed for 0.3.0 in #158): the name is trimmed
// with JS trim(), a blank name is 422 VALIDATION_FAILED (field: name), and the trimmed name must be
// unique (409 DUPLICATE_RESOURCE). Case is kept as typed, because case sensitivity is still open
// (CR3-17). A success here is not evidence of server-side validation or of the real API.

export type MockIngredientsFault =
  | 'network' // request fails before the server applies it
  | 'server-error' // 500 INTERNAL_ERROR, nothing created
  | 'forbidden'; // 403 FORBIDDEN

export interface MockIngredientsServiceOptions {
  /** Existing ingredients, for example the Figma sample records. They are copied, not changed. */
  ingredients: Ingredient[];
  /** Simulated response time, in ms. */
  latencyMs?: number;
  now?: () => Date;
  newId?: () => string;
}

export interface MockIngredientsService extends IngredientsService {
  /** Makes the next create call fail once. */
  failNext(fault: MockIngredientsFault): void;
  snapshot(): Ingredient[];
  /** Request bodies in the order they were received, including rejected ones. */
  readonly calls: IngredientCreate[];
}

function problem(status: number, code: string, title: string, detail?: string): ApiProblemError {
  const body: Problem = { type: 'about:blank', title, status, code, ...(detail ? { detail } : {}) };
  return new ApiProblemError(status, body);
}

export function createMockIngredientsService(options: MockIngredientsServiceOptions): MockIngredientsService {
  const ingredients = options.ingredients.map((ingredient) => structuredClone(ingredient));
  const latency = options.latencyMs ?? 0;
  const now = options.now ?? (() => new Date());
  const newId = options.newId ?? (() => randomUuid());
  const faults: MockIngredientsFault[] = [];
  const calls: IngredientCreate[] = [];

  return {
    calls,
    failNext(fault) {
      faults.push(fault);
    },
    snapshot() {
      return structuredClone(ingredients);
    },
    async createIngredient(input: IngredientCreate, requestOptions?: RequestOptions) {
      calls.push(structuredClone(input));
      await wait(latency, requestOptions?.signal);

      const fault = faults.shift();
      if (fault === 'network') throw new NetworkError();
      if (fault === 'server-error') throw problem(500, 'INTERNAL_ERROR', 'Internal server error');
      if (fault === 'forbidden') {
        throw problem(403, 'FORBIDDEN', 'Forbidden', 'Only managers can create ingredients.');
      }

      // #135: trimmed before the blank and unique checks; case is kept (CR3-17 open).
      const name = input.name.trim();
      if (name === '') {
        throw new ApiProblemError(422, {
          type: 'about:blank',
          title: 'Validation failed',
          status: 422,
          code: 'VALIDATION_FAILED',
          detail: 'One or more fields are invalid.',
          errors: [{ field: 'name', message: 'Enter a name.' }],
        });
      }

      if (ingredients.some((ingredient) => ingredient.name === name)) {
        throw problem(409, 'DUPLICATE_RESOURCE', 'Duplicate resource', `An ingredient named "${name}" already exists.`);
      }

      const timestamp = now().toISOString();
      const created: Ingredient = {
        id: newId(),
        name,
        unit: input.unit,
        lowStockThreshold: input.lowStockThreshold,
        active: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      ingredients.push(created);
      return structuredClone(created);
    },
  };
}
