import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError, UnexpectedResponseError } from '../../api/errors';
import type { InventoryService } from '../../api/inventoryService';
import type { InventoryItem } from '../../api/types';
import {
  AT_LEAST_ONE_INGREDIENT,
  CHOOSE_INGREDIENT,
  describeRecipeSaveFailure,
  INGREDIENT_REPEATED,
  loadIngredientChoices,
  QUANTITY_POSITIVE,
  toRecipeInput,
  validateRecipeRows,
  type RecipeRow,
} from './recipeForm';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const row = (ingredientId: string, quantity: string, key = ingredientId || 'new'): RecipeRow => ({ key, ingredientId, quantity });

describe('validateRecipeRows', () => {
  it('accepts positive quantities of different ingredients', () => {
    expect(validateRecipeRows([row(A, '300'), row(B, ' 0.5 ')])).toEqual({ rows: {} });
  });

  it('needs at least one line', () => {
    expect(validateRecipeRows([])).toEqual({ form: AT_LEAST_ONE_INGREDIENT, rows: {} });
  });

  it.each(['', '  ', '0', '-1', 'abc', 'Infinity'])('rejects the quantity %j', (quantity) => {
    expect(validateRecipeRows([row(A, quantity)]).rows[0]).toEqual({ quantity: QUANTITY_POSITIVE });
  });

  it('needs an ingredient on every line and each ingredient once, compared without case', () => {
    expect(validateRecipeRows([row(A, '1'), row('', '1'), row(A.toUpperCase(), '2', 'second')]).rows).toEqual({
      1: { ingredient: CHOOSE_INGREDIENT },
      2: { ingredient: INGREDIENT_REPEATED },
    });
  });
});

describe('toRecipeInput', () => {
  it('builds the lines in form order with numbers', () => {
    expect(toRecipeInput([row(B, ' 20 '), row(A, '0.25')])).toEqual({
      lines: [
        { ingredientId: B, quantity: 20 },
        { ingredientId: A, quantity: 0.25 },
      ],
    });
  });
});

describe('describeRecipeSaveFailure', () => {
  const invalid = (errors: Array<{ field: string; message: string }>) =>
    new ApiProblemError(422, { type: 'about:blank', title: 'Validation failed', status: 422, code: 'VALIDATION_FAILED', errors });

  it('puts lines[i] errors on row i and a lines error on the recipe', () => {
    const failure = describeRecipeSaveFailure(
      invalid([
        { field: 'lines[1].quantity', message: 'quantity must be a positive number' },
        { field: 'lines[0].ingredientId', message: 'ingredientId must be a UUID' },
        { field: 'lines', message: 'each ingredientId may appear only once (lines[2] repeats lines[0])' },
      ]),
    );
    expect(failure).toEqual({
      errors: {
        form: 'each ingredientId may appear only once (lines[2] repeats lines[0])',
        rows: { 0: { ingredient: 'ingredientId must be a UUID' }, 1: { quantity: 'quantity must be a positive number' } },
      },
      uncertain: false,
      inactive: false,
    });
  });

  it('lists fields it cannot place above the form', () => {
    const failure = describeRecipeSaveFailure(invalid([{ field: 'notes', message: 'property notes should not exist' }]));
    expect(failure.notice).toEqual({ title: 'The recipe was not saved.', detail: 'notes: property notes should not exist', code: 'VALIDATION_FAILED' });
  });

  it('marks INGREDIENT_INACTIVE so the form checks the lines against the active ingredients', () => {
    const failure = describeRecipeSaveFailure(
      new ApiProblemError(422, { type: 'about:blank', title: 'Ingredient inactive', status: 422, code: 'INGREDIENT_INACTIVE' }),
    );
    expect(failure).toMatchObject({ inactive: true, uncertain: false, notice: { code: 'INGREDIENT_INACTIVE' } });
  });

  it('reports 404 and 403 with the server text and code', () => {
    const missing = describeRecipeSaveFailure(
      new ApiProblemError(404, { type: 'about:blank', title: 'Not found', status: 404, code: 'RESOURCE_NOT_FOUND', detail: 'Menu item x not found.' }),
    );
    expect(missing.notice).toEqual({
      title: 'The recipe was not saved.',
      detail: 'This menu item no longer exists. Menu item x not found.',
      code: 'RESOURCE_NOT_FOUND',
    });
    const forbidden = describeRecipeSaveFailure(
      new ApiProblemError(403, { type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN', detail: 'Managers only.' }),
    );
    expect(forbidden.notice).toEqual({ title: 'The recipe was not saved.', detail: 'Managers only.', code: 'FORBIDDEN' });
  });

  it.each([
    ['no answer', new NetworkError()],
    ['a 5xx', new ApiProblemError(503, { type: 'about:blank', title: 'Unavailable', status: 503, code: 'SERVICE_UNAVAILABLE' })],
    ['an unreadable 200', new UnexpectedResponseError(200, 'Expected the published recipe')],
  ])('says the recipe may have been saved after %s', (_label, error) => {
    const failure = describeRecipeSaveFailure(error);
    expect(failure.uncertain).toBe(true);
    expect(failure.notice?.title).toBe('The recipe may have been saved.');
  });
});

describe('loadIngredientChoices', () => {
  function item(n: number, active = true): InventoryItem {
    return {
      ingredientId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      ingredientName: `Ingredient ${n}`,
      ingredientActive: active,
      unit: 'g',
      onHand: 0,
      reserved: 0,
      available: 0,
      lowStockThreshold: 0,
      lowStock: false,
      updatedAt: '2026-12-08T09:00:00Z',
    };
  }

  it('reads every page of active ingredients from GET /inventory', async () => {
    const queries: unknown[] = [];
    const all = Array.from({ length: 150 }, (_, i) => item(i + 1, i !== 3));
    const inventory: InventoryService = {
      listInventory: async (query) => {
        queries.push(query);
        const items = all.slice((query.page - 1) * query.size, query.page * query.size);
        return { items, page: { number: query.page, size: query.size, totalItems: all.length, totalPages: 2 } };
      },
      listMovements: () => Promise.reject(new Error('not used')),
    };
    const choices = await loadIngredientChoices(inventory);
    expect(queries).toEqual([
      { page: 1, size: 100, active: true },
      { page: 2, size: 100, active: true },
    ]);
    // An inactive row that the server returns anyway is left out.
    expect(choices).toHaveLength(149);
    expect(choices[0]).toEqual({ id: all[0]!.ingredientId, name: 'Ingredient 1', unit: 'g' });
  });
});
