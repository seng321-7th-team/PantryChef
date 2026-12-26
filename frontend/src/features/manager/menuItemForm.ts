import { ApiProblemError, isUncertainOutcome } from '../../api/errors';
import type { MenuItem, MenuItemCreate, MenuItemUpdate } from '../../api/types';
import { hasErrors, toRecipeInput, type RecipeFormErrors, type RecipeRow } from './recipeForm';

/**
 * Menu details of New menu item (scr-06c, scr-06f) and of Edit details. The rules follow
 * `MenuItemCreate` and `MenuItemUpdate`: a name of 1–100 characters after trimming (the server trims
 * it), a description of at most 500 characters and a price of 0–9999999999.99 TRY in steps of 0.01.
 * The server checks again and decides.
 */

export type MenuItemField = 'name' | 'price' | 'description';
export const MENU_ITEM_FIELDS: readonly MenuItemField[] = ['name', 'price', 'description'];

export interface MenuItemFormValues {
  name: string;
  /** The input text. */
  price: string;
  description: string;
}

export type MenuItemFieldErrors = Partial<Record<MenuItemField, string>>;

export interface FormNotice {
  title: string;
  detail: string;
  code?: string | undefined;
}

export const EMPTY_MENU_ITEM_FORM: MenuItemFormValues = { name: '', price: '', description: '' };

export const NAME_REQUIRED = 'Name is required.';
export const NAME_TOO_LONG = 'Name must be 100 characters or fewer.';
export const PRICE_REQUIRED = 'Price is required.';
export const PRICE_NOT_A_NUMBER = 'Enter the price as a number, for example 90.00.';
export const PRICE_NEGATIVE = 'Price must be 0 or more.';
export const PRICE_DECIMALS = 'Use at most two decimals, for example 90.50.';
export const PRICE_TOO_HIGH = 'Price must be 9999999999.99 TRY or less.';
export const DESCRIPTION_TOO_LONG = 'Description must be 500 characters or fewer.';

const MAX_PRICE = 9999999999.99;
/** Digits with an optional decimal point and at most two decimals. */
const PRICE_FORMAT = /^\d+(?:\.\d{1,2})?$/;

const length = (text: string) => Array.from(text).length;

/** The client checks of the menu details. An empty object means there is nothing to show. */
export function validateMenuItemForm(values: MenuItemFormValues): MenuItemFieldErrors {
  const errors: MenuItemFieldErrors = {};
  const name = values.name.trim();
  if (name === '') errors.name = NAME_REQUIRED;
  else if (length(name) > 100) errors.name = NAME_TOO_LONG;

  const price = values.price.trim();
  const number = Number(price);
  if (price === '') errors.price = PRICE_REQUIRED;
  else if (!Number.isFinite(number)) errors.price = PRICE_NOT_A_NUMBER;
  else if (number < 0) errors.price = PRICE_NEGATIVE;
  else if (!PRICE_FORMAT.test(price)) errors.price = /^\d+\.\d{3,}$/.test(price) ? PRICE_DECIMALS : PRICE_NOT_A_NUMBER;
  else if (number > MAX_PRICE) errors.price = PRICE_TOO_HIGH;

  // The description is sent trimmed, so the limit applies to the trimmed text.
  if (length(values.description.trim()) > 500) errors.description = DESCRIPTION_TOO_LONG;
  return errors;
}

export function firstInvalidMenuItemField(errors: MenuItemFieldErrors): MenuItemField | undefined {
  return MENU_ITEM_FIELDS.find((field) => errors[field] !== undefined);
}

/**
 * The `POST /menu-items` body. Call after `validateMenuItemForm` and `validateRecipeRows`. The name is
 * sent trimmed, an empty description is left out, and `active` is always `true` (scr-06c shows
 * "Active: Yes" as fixed).
 */
export function toMenuItemCreate(values: MenuItemFormValues, rows: readonly RecipeRow[]): MenuItemCreate {
  const description = values.description.trim();
  return {
    name: values.name.trim(),
    ...(description !== '' ? { description } : {}),
    price: Number(values.price.trim()),
    active: true,
    recipe: toRecipeInput(rows),
  };
}

/** The Edit details form's starting values: the item as it was loaded. */
export function editMenuItemValues(item: MenuItem): MenuItemFormValues {
  return { name: item.name, price: item.price.toFixed(2), description: item.description ?? '' };
}

/**
 * The `PUT /menu-items/{menuItemId}` body for Save changes: the entered name, price and description,
 * and the item's current `active` flag, so saving an archived item keeps it archived. An emptied
 * description is sent as `""` to clear it; one that was and stays empty is left out (unchanged).
 */
export function toMenuItemUpdate(values: MenuItemFormValues, item: MenuItem): MenuItemUpdate {
  const description = values.description.trim();
  const keepOut = description === '' && (item.description ?? '') === '';
  return {
    name: values.name.trim(),
    ...(keepOut ? {} : { description }),
    price: Number(values.price.trim()),
    active: item.active,
  };
}

/**
 * The `PUT` body for Restore item: the saved name, price and description with `active: true`; never
 * only `{ active: true }` (name and price are required), and unsaved edits are not part of it.
 */
export function toRestoreBody(item: MenuItem): MenuItemUpdate {
  return {
    name: item.name,
    ...(item.description !== undefined ? { description: item.description } : {}),
    price: item.price,
    active: true,
  };
}

export const formatPrice = (price: number) => `${price.toFixed(2)} TRY`;

function serverText(error: ApiProblemError): string {
  return error.problem?.detail ?? error.problem?.title ?? `The server answered with ${error.status}.`;
}

// ------------------------------------------------------------------------------------------------
// New menu item

export interface CreateFailure {
  fields: MenuItemFieldErrors;
  recipe: RecipeFormErrors;
  notice?: FormNotice;
  /** `422 INGREDIENT_INACTIVE`: the screen reads the active ingredients again and marks the lines. */
  inactive: boolean;
  /** No clear answer: the item may have been created. */
  uncertain: boolean;
}

const NOT_CREATED = 'The menu item was not created.';
const RECIPE_LINE = /^recipe\.lines\[(\d+)\]\.(ingredientId|quantity)$/;

/**
 * Turns a rejected `createMenuItem` call into messages for the form.
 * - No answer, a 5xx or an unreadable 2xx: the item may have been created. `POST /menu-items` has no
 *   Idempotency-Key, so the notice says that a repeat may create a second item.
 * - `422 INGREDIENT_INACTIVE`: a notice; the problem has no `errors[]`, so the lines are marked after
 *   the active ingredients are read again.
 * - `422 VALIDATION_FAILED`: `name`, `price` and `description` under their fields,
 *   `recipe.lines[i].ingredientId` and `recipe.lines[i].quantity` under line `i` (the body keeps the
 *   order of the form), `recipe.lines` and `recipe` above the lines, anything else in the notice.
 * - Anything else (for example 403): a notice with the server's text and code. A `401` has already
 *   ended the session through the shared client.
 */
export function describeCreateFailure(error: unknown): CreateFailure {
  const none = { fields: {}, recipe: { rows: {} }, inactive: false, uncertain: false };
  if (isUncertainOutcome(error)) {
    return {
      ...none,
      uncertain: true,
      notice: {
        title: 'The menu item may have been created.',
        detail:
          'No clear answer came back. Check the Recipes list before you try again: creating it again may add a second menu item.',
        code: error instanceof ApiProblemError ? error.code : undefined,
      },
    };
  }
  if (!(error instanceof ApiProblemError)) {
    return { ...none, notice: { title: NOT_CREATED, detail: 'Something went wrong. Try again.' } };
  }
  if (error.code === 'INGREDIENT_INACTIVE') {
    return {
      ...none,
      inactive: true,
      notice: { title: NOT_CREATED, detail: 'An ingredient of this recipe is no longer active. Choose another one for the marked lines.', code: error.code },
    };
  }

  const fields: MenuItemFieldErrors = {};
  const recipe: RecipeFormErrors = { rows: {} };
  const unmatched: string[] = [];
  for (const fieldError of error.problem?.errors ?? []) {
    const field = MENU_ITEM_FIELDS.find((name) => name === fieldError.field);
    const line = RECIPE_LINE.exec(fieldError.field);
    if (field) {
      fields[field] ??= fieldError.message;
    } else if (line) {
      const row = (recipe.rows[Number(line[1])] ??= {});
      if (line[2] === 'ingredientId') row.ingredient ??= fieldError.message;
      else row.quantity ??= fieldError.message;
    } else if (fieldError.field === 'recipe.lines' || fieldError.field === 'recipe') {
      recipe.form ??= fieldError.message;
    } else {
      unmatched.push(`${fieldError.field}: ${fieldError.message}`);
    }
  }
  const found = Object.keys(fields).length > 0 || hasErrors(recipe);
  if (found && unmatched.length === 0) return { ...none, fields, recipe };
  const detail = unmatched.length > 0 ? unmatched.join(' ') : serverText(error);
  return { ...none, fields, recipe, notice: { title: NOT_CREATED, detail, code: error.code } };
}

// ------------------------------------------------------------------------------------------------
// Edit details, Archive item and Restore item

export interface ChangeFailure {
  fields: MenuItemFieldErrors;
  notice?: FormNotice;
  /** The list should be read again: it may not show the item as it is now. */
  reload: boolean;
}

export type MenuItemChangeKind = 'save' | 'archive' | 'restore';

const NOT_DONE: Record<MenuItemChangeKind, string> = {
  save: 'The changes were not saved.',
  archive: 'The menu item was not archived.',
  restore: 'The menu item was not restored.',
};

const MAYBE_DONE: Record<MenuItemChangeKind, string> = {
  save: 'The changes may have been saved.',
  archive: 'The menu item may have been archived.',
  restore: 'The menu item may have been restored.',
};

/** The message of `409 RESOURCE_IN_USE`, the only `409` of `PUT` and `DELETE /menu-items/{menuItemId}`. */
export const IN_OPEN_ORDER =
  'This menu item is in a pending or preparing order, so it can’t be archived now. Try again after those orders are served or cancelled.';

/**
 * A rejected `updateMenuItem` (Save changes, Restore item) or `archiveMenuItem` (Archive item).
 * - No answer, a 5xx or an unreadable 2xx: the change may have been saved; notice, and the list is
 *   read again.
 * - `409 RESOURCE_IN_USE`: the item is in a `PENDING` or `PREPARING` order; notice with the code.
 * - `404`: the item no longer exists; notice, and the list is read again.
 * - `422` `errors[]`: under `name`, `price` or `description` when the field matches (Save changes);
 *   other fields in the notice.
 * - Anything else (for example 403): the server's text and code. A `401` has already ended the session.
 */
export function describeChangeFailure(error: unknown, kind: MenuItemChangeKind): ChangeFailure {
  if (isUncertainOutcome(error)) {
    return {
      fields: {},
      reload: true,
      notice: {
        title: MAYBE_DONE[kind],
        detail: 'No clear answer came back. A menu list refresh has been requested. Check the current menu item before you try again.',
        code: error instanceof ApiProblemError ? error.code : undefined,
      },
    };
  }
  if (!(error instanceof ApiProblemError)) {
    return { fields: {}, reload: false, notice: { title: NOT_DONE[kind], detail: 'Something went wrong. Try again.' } };
  }
  if (error.code === 'RESOURCE_IN_USE') {
    return { fields: {}, reload: false, notice: { title: NOT_DONE[kind], detail: IN_OPEN_ORDER, code: error.code } };
  }
  if (error.status === 404) {
    return {
      fields: {},
      reload: true,
      notice: { title: NOT_DONE[kind], detail: `This menu item no longer exists. ${serverText(error)}`, code: error.code },
    };
  }

  const fields: MenuItemFieldErrors = {};
  const unmatched: string[] = [];
  for (const fieldError of error.problem?.errors ?? []) {
    const field = kind === 'save' ? MENU_ITEM_FIELDS.find((name) => name === fieldError.field) : undefined;
    if (field) fields[field] ??= fieldError.message;
    else unmatched.push(`${fieldError.field}: ${fieldError.message}`);
  }
  if (Object.keys(fields).length > 0 && unmatched.length === 0) return { fields, reload: false };
  const detail = unmatched.length > 0 ? unmatched.join(' ') : serverText(error);
  return { fields, reload: false, notice: { title: NOT_DONE[kind], detail, code: error.code } };
}
