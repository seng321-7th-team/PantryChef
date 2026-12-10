import { ApiProblemError, isUncertainOutcome } from '../../api/errors';
import type { InventoryService } from '../../api/inventoryService';
import type { RequestOptions } from '../../api/ordersService';
import type { Recipe, RecipeInput, Unit } from '../../api/types';

/** An ingredient a new recipe version may use. */
export interface IngredientChoice {
  id: string;
  name: string;
  unit: Unit;
}

/** One line of the edit form. `quantity` is the input text; `key` keeps React rows stable. */
export interface RecipeRow {
  key: string;
  ingredientId: string;
  quantity: string;
}

export interface RowErrors {
  ingredient?: string;
  quantity?: string;
}

export interface RecipeFormErrors {
  /** Message for the recipe as a whole, for example no lines. */
  form?: string;
  /** By row index. */
  rows: Record<number, RowErrors>;
}

export const AT_LEAST_ONE_INGREDIENT = 'At least one ingredient is required.';
export const CHOOSE_INGREDIENT = 'Choose an ingredient.';
export const QUANTITY_POSITIVE = 'Quantity per portion must be greater than 0.';
export const INGREDIENT_REPEATED = 'This ingredient is already in the recipe.';
export const INGREDIENT_NOT_ACTIVE = 'This ingredient is inactive. Choose another one.';

export const INVALID_INGREDIENT_ID = 'Choose an ingredient with a valid identifier.';

/**
 * UUID format validation aligned with the backend's IsUUID('all').
 * Matches validator 13.15.35: UUID v1-v8, RFC variant, nil and max.
 */
const INGREDIENT_UUID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;

export interface RecipeValidationContext {
  /**
   * Successfully loaded active ingredient IDs.
   * Omit when the ingredient list is unavailable or being refreshed.
   */
  activeIngredientIds?: ReadonlySet<string>;
}

export type RecipeInvalidField =
  | { field: 'form' }
  | { field: 'ingredient' | 'quantity'; rowIndex: number };

/** Returns the first invalid field in visual form order. */
export function firstInvalidRecipeField(
  errors: RecipeFormErrors,
): RecipeInvalidField | undefined {
  if (errors.form !== undefined) return { field: 'form' };

  const indices = Object.keys(errors.rows).map(Number).sort((a, b) => a - b);

  for (const rowIndex of indices) {
    const row = errors.rows[rowIndex];
    if (row?.ingredient !== undefined) return { field: 'ingredient', rowIndex };
    if (row?.quantity !== undefined) return { field: 'quantity', rowIndex };
  }

  return undefined;
}

let nextKey = 0;
export function newRowKey(): string {
  nextKey += 1;
  return `row-${nextKey}`;
}

/** The form rows for a recipe's current lines. */
export function rowsFromRecipe(recipe: Recipe): RecipeRow[] {
  return recipe.lines.map((line) => ({ key: newRowKey(), ingredientId: line.ingredientId, quantity: String(line.quantity) }));
}

export function hasErrors(errors: RecipeFormErrors): boolean {
  return errors.form !== undefined || Object.keys(errors.rows).length > 0;
}

/**
 * The client checks, the same rules as the backend's `RecipeInput` (contract 0.4.0): at least one
 * line, an ingredient on every line and each ingredient only once, and a quantity per portion that
 * is a finite number greater than 0. Loaded active ingredient references are
 * checked when available. The server remains authoritative and decides whether
 * an ingredient is still active.
 */
export function validateRecipeRows(
  rows: readonly RecipeRow[],
  context: RecipeValidationContext = {},
): RecipeFormErrors {
  const errors: RecipeFormErrors = { rows: {} };
  if (rows.length === 0) errors.form = AT_LEAST_ONE_INGREDIENT;
  const activeIds = context.activeIngredientIds === undefined
    ? undefined
    : new Set(Array.from(context.activeIngredientIds, (id) => id.toLowerCase()));
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const rowErrors: RowErrors = {};
    const ingredientId = row.ingredientId.toLowerCase();

    if (ingredientId.trim() === '') {
      rowErrors.ingredient = CHOOSE_INGREDIENT;
    } else if (!INGREDIENT_UUID.test(ingredientId)) {
      rowErrors.ingredient = INVALID_INGREDIENT_ID;
    } else if (seen.has(ingredientId)) {
      rowErrors.ingredient = INGREDIENT_REPEATED;
    } else {
      seen.add(ingredientId);
      if (activeIds !== undefined && !activeIds.has(ingredientId)) {
        rowErrors.ingredient = INGREDIENT_NOT_ACTIVE;
      }
    }
    const text = row.quantity.trim();
    const quantity = Number(text);
    if (text === '' || !Number.isFinite(quantity) || quantity <= 0) rowErrors.quantity = QUANTITY_POSITIVE;
    if (rowErrors.ingredient !== undefined || rowErrors.quantity !== undefined) errors.rows[index] = rowErrors;
  });
  return errors;
}

/** The `PUT /recipes/{menuItemId}` body, lines in the order of the form. Call after `validateRecipeRows`. */
export function toRecipeInput(rows: readonly RecipeRow[]): RecipeInput {
  return { lines: rows.map((row) => ({ ingredientId: row.ingredientId, quantity: Number(row.quantity.trim()) })) };
}

/** Rows per request when the active ingredients are read (`Size` maximum). */
const CHOICES_PAGE_SIZE = 100;

/**
 * Every active ingredient, from `GET /inventory?active=true` (each row has the ingredient's id, name
 * and unit). The contract also offers `GET /ingredients?active=true`; this screen uses the inventory
 * read that the frontend already has.
 */
export async function loadIngredientChoices(inventory: InventoryService, options?: RequestOptions): Promise<IngredientChoice[]> {
  const choices: IngredientChoice[] = [];
  for (let page = 1; ; page += 1) {
    const result = await inventory.listInventory({ page, size: CHOICES_PAGE_SIZE, active: true }, options);
    for (const item of result.items) {
      if (item.ingredientActive) choices.push({ id: item.ingredientId, name: item.ingredientName, unit: item.unit });
    }
    if (page >= result.page.totalPages) return choices;
  }
}

export interface SaveFailure {
  errors: RecipeFormErrors;
  notice?: { title: string; detail: string; code?: string | undefined };
  /** No clear answer: the version may have been published. */
  uncertain: boolean;
  /** `422 INGREDIENT_INACTIVE`: the rows with inactive ingredients are found by reading the active ingredients again. */
  inactive: boolean;
}

const NOT_SAVED = 'The recipe was not saved.';
const LINE_FIELD = /^lines\[(\d+)\]\.(ingredientId|quantity)$/;

/**
 * Turns a rejected `replaceRecipe` call into messages for the form.
 *
 * - No answer, a 5xx or an unreadable 2xx: the new version may have been published.
 * - `422 INGREDIENT_INACTIVE`: a notice with the server's text; the problem has no `errors[]`.
 * - `422 VALIDATION_FAILED`: `lines[i].ingredientId` and `lines[i].quantity` go to row `i` (the body
 *   keeps the order of the form), `lines` to the whole recipe, anything else above the form.
 * - `404`: the menu item doesn't exist any more. Other answers (for example `403`) show the
 *   server's text and code. A `401` has already ended the session through the shared client.
 */
export function describeRecipeSaveFailure(error: unknown): SaveFailure {
  const empty: RecipeFormErrors = { rows: {} };
  if (isUncertainOutcome(error)) {
    return {
      errors: empty,
      uncertain: true,
      inactive: false,
      notice: {
        title: 'The recipe may have been saved.',
        detail: 'No clear answer came back. The recipe and its versions were loaded again: check the current version before you publish again.',
        code: error instanceof ApiProblemError ? error.code : undefined,
      },
    };
  }
  if (!(error instanceof ApiProblemError)) {
    return { errors: empty, uncertain: false, inactive: false, notice: { title: NOT_SAVED, detail: 'Something went wrong. Try again.' } };
  }
  const serverText = error.problem?.detail ?? error.problem?.title ?? `The server answered with ${error.status}.`;
  if (error.code === 'INGREDIENT_INACTIVE') {
    return {
      errors: empty,
      uncertain: false,
      inactive: true,
      notice: { title: NOT_SAVED, detail: 'An ingredient of this recipe is no longer active. Choose another one for the marked lines.', code: error.code },
    };
  }
  if (error.status === 404) {
    return {
      errors: empty,
      uncertain: false,
      inactive: false,
      notice: { title: NOT_SAVED, detail: `This menu item no longer exists. ${serverText}`, code: error.code },
    };
  }

  const errors: RecipeFormErrors = { rows: {} };
  const unmatched: string[] = [];
  for (const fieldError of error.problem?.errors ?? []) {
    const match = LINE_FIELD.exec(fieldError.field);
    if (match) {
      const index = Number(match[1]);
      const rowErrors = (errors.rows[index] ??= {});
      if (match[2] === 'ingredientId') rowErrors.ingredient ??= fieldError.message;
      else rowErrors.quantity ??= fieldError.message;
    } else if (fieldError.field === 'lines') {
      errors.form ??= fieldError.message;
    } else {
      unmatched.push(`${fieldError.field}: ${fieldError.message}`);
    }
  }
  if (hasErrors(errors) && unmatched.length === 0) return { errors, uncertain: false, inactive: false };
  const detail = unmatched.length > 0 ? unmatched.join(' ') : serverText;
  return { errors, uncertain: false, inactive: false, notice: { title: NOT_SAVED, detail, code: error.code } };
}
