import { ApiProblemError, isUncertainOutcome } from '../../api/errors';
import type { IngredientUpdate, InventoryItem } from '../../api/types';
import {
  DUPLICATE_NAME,
  INGREDIENT_FIELDS,
  toIngredientCreate,
  type FormNotice,
  type IngredientFieldErrors,
  type IngredientFormValues,
} from './ingredientForm';

/**
 * Edit ingredient (scr-04g) and Deactivate (scr-04h) in http mode. The field rules are the same as
 * for New ingredient, so the form uses `validateIngredientForm`: a name of 1–100 characters after
 * trimming, a unit of `g`, `ml` or `piece`, and a low-stock threshold of at least 0. The server
 * checks again and decides on uniqueness, letter case and stock.
 */

/** The form's starting values: the row as it was loaded. */
export function editFormValues(item: InventoryItem): IngredientFormValues {
  return { name: item.ingredientName, unit: item.unit, lowStockThreshold: String(item.lowStockThreshold) };
}

/**
 * scr-04g: the unit is locked while the loaded row shows stock or reservations, because the server
 * would answer `409 RESOURCE_IN_USE`. The row can be out of date, so the server's answer still counts.
 */
export function unitLocked(item: InventoryItem): boolean {
  return item.onHand !== 0 || item.reserved !== 0;
}

/**
 * The `PUT /ingredients/{ingredientId}` body: every field of `IngredientUpdate`. `active` is the
 * ingredient's current flag for Save changes, and `true` for Reactivate; Deactivate uses `DELETE`.
 */
export function toIngredientUpdate(
  values: IngredientFormValues,
  active: boolean,
): { ok: true; body: IngredientUpdate } | { ok: false; errors: IngredientFieldErrors } {
  const built = toIngredientCreate(values);
  return built.ok ? { ok: true, body: { ...built.body, active } } : built;
}

export interface EditFailure {
  fields: IngredientFieldErrors;
  notice?: FormNotice;
  /** The stock list should be read again: it may not show the ingredient as it is now. */
  reload: boolean;
}

/** scr-04g: the unit hint, and the message when the server refuses a unit change. */
export const UNIT_LOCKED_HINT = 'Locked while the ingredient has stock or reservations.';
export const UNIT_IN_USE = "The unit can't be changed while the ingredient has stock or reservations.";

const NOT_SAVED = 'The changes were not saved.';
const NOT_DEACTIVATED = 'The ingredient was not deactivated.';

function serverText(error: ApiProblemError): string {
  return error.problem?.detail ?? error.problem?.title ?? `The server answered with ${error.status}.`;
}

function unclear(title: string, error: unknown): EditFailure {
  return {
    fields: {},
    reload: true,
    notice: {
      title,
      detail: 'No clear answer came back. A stock refresh has been requested. Check the current ingredient details before you try again.',
      code: error instanceof ApiProblemError ? error.code : undefined,
    },
  };
}

/**
 * A rejected `updateIngredient` (Save changes or Reactivate) as messages for the form.
 * - No answer, a 5xx answer or an unreadable answer: the change may have been saved, and the request
 *   has no Idempotency-Key, so the notice says so and the stock levels are read again.
 * - `409 DUPLICATE_RESOURCE`: under Name (the names are unique, inactive ingredients included).
 * - `409 RESOURCE_IN_USE`: under Unit; the stock levels are read again, so the lock shows.
 * - `404`: the ingredient is gone; notice, and the stock levels are read again.
 * - Problem `errors[]` (422): each message under its field when `field` is exactly `name`, `unit` or
 *   `lowStockThreshold`; other fields (for example `active`) are listed in the notice.
 * - Anything else (for example 403): a notice with the server's text and code. A `401` has already
 *   ended the session through the shared client.
 */
export function describeEditFailure(error: unknown): EditFailure {
  if (isUncertainOutcome(error)) return unclear('The changes may have been saved.', error);
  if (!(error instanceof ApiProblemError)) {
    return { fields: {}, reload: false, notice: { title: NOT_SAVED, detail: 'Something went wrong. Try again.' } };
  }
  if (error.code === 'DUPLICATE_RESOURCE') return { fields: { name: DUPLICATE_NAME }, reload: false };
  if (error.code === 'RESOURCE_IN_USE') return { fields: { unit: UNIT_IN_USE }, reload: true };
  if (error.status === 404) {
    return {
      fields: {},
      reload: true,
      notice: { title: NOT_SAVED, detail: `This ingredient no longer exists. ${serverText(error)}`, code: error.code },
    };
  }

  const fields: IngredientFieldErrors = {};
  const unmatched: string[] = [];
  for (const fieldError of error.problem?.errors ?? []) {
    const field = INGREDIENT_FIELDS.find((name) => name === fieldError.field);
    if (field) fields[field] ??= fieldError.message;
    else unmatched.push(`${fieldError.field}: ${fieldError.message}`);
  }
  if (Object.keys(fields).length > 0 && unmatched.length === 0) return { fields, reload: false };
  const detail = unmatched.length > 0 ? unmatched.join(' ') : serverText(error);
  return { fields, reload: false, notice: { title: NOT_SAVED, detail, code: error.code } };
}

/**
 * A rejected `deactivateIngredient` (`DELETE`). It has no body, so there are no field errors:
 * unclear answers say it may have been deactivated and read the stock levels again; `404` says the
 * ingredient is gone; anything else shows the server's text and code.
 */
export function describeDeactivateFailure(error: unknown): EditFailure {
  if (isUncertainOutcome(error)) return unclear('The ingredient may have been deactivated.', error);
  if (!(error instanceof ApiProblemError)) {
    return { fields: {}, reload: false, notice: { title: NOT_DEACTIVATED, detail: 'Something went wrong. Try again.' } };
  }
  if (error.status === 404) {
    return {
      fields: {},
      reload: true,
      notice: { title: NOT_DEACTIVATED, detail: `This ingredient no longer exists. ${serverText(error)}`, code: error.code },
    };
  }
  return { fields: {}, reload: false, notice: { title: NOT_DEACTIVATED, detail: serverText(error), code: error.code } };
}
