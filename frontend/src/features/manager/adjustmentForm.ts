import { ApiProblemError, isUncertainOutcome } from '../../api/errors';
import type { StockAdjustmentInput, StockAdjustmentReason } from '../../api/types';
import type { FormNotice } from './ingredientForm';

/**
 * What the Adjust stock form holds. `ingredientId` comes from the row that opened the form; the
 * quantity stays the raw text of the input, so "+5000" and "-250" can be typed.
 */
export interface AdjustmentFormValues {
  ingredientId: string;
  quantity: string;
  reason: StockAdjustmentReason | '';
  note: string;
}

export type AdjustmentField = keyof AdjustmentFormValues;

/** One message per invalid field. An empty object means there is nothing to show. */
export type AdjustmentFieldErrors = Partial<Record<AdjustmentField, string>>;

/** Order of the fields on the form, for moving focus to the first error. */
export const ADJUSTMENT_FIELDS: readonly AdjustmentField[] = ['ingredientId', 'quantity', 'reason', 'note'];

/** `StockAdjustmentReason` of api/openapi.yaml in contract order, with the labels of scr-04b. */
export const ADJUSTMENT_REASONS: readonly { value: StockAdjustmentReason; label: string }[] = [
  { value: 'INITIAL_STOCK', label: 'Opening stock' },
  { value: 'PURCHASE_RECEIVED', label: 'Purchase received' },
  { value: 'PHYSICAL_COUNT_CORRECTION', label: 'Physical count correction' },
  { value: 'WASTE', label: 'Waste or spoilage' },
  { value: 'LATE_CANCELLATION_CORRECTION', label: 'Late cancellation correction' },
  { value: 'OTHER', label: 'Other' },
];

/** `StockAdjustmentInput.note` maxLength in the contract, counted in code points like the API. */
export const NOTE_MAX_LENGTH = 500;

export const INVALID_ADJUSTMENT_INGREDIENT_ID =
  'The ingredient identifier is invalid. Reload the inventory and try again.';

export const NOTE_CONTAINS_NULL =
  'Note must not contain null characters.';

/**
 * Matches backend IsUUID('all') and validator 13.15.35:
 * UUID versions 1-8, RFC variant, nil and max.
 */
const INGREDIENT_UUID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;

export function emptyAdjustmentForm(ingredientId: string): AdjustmentFormValues {
  return { ingredientId, quantity: '', reason: '', note: '' };
}

// A plain decimal with an optional sign. Number() alone would also take "0x10", "1e3" or "Infinity".
const DECIMAL = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;

/** The quantity as a number, or `null` if the text isn't a plain decimal. */
export function parseQuantity(text: string): number | null {
  const trimmed = text.trim();
  if (!DECIMAL.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

export type AdjustmentFormValidator = (values: AdjustmentFormValues) => AdjustmentFieldErrors;

/**
 * Client-side checks aligned with StockAdjustmentInput and the backend DTO:
 * a valid ingredient UUID, a finite non-zero quantity, positive for INITIAL_STOCK,
 * an allowed reason and a note of at most 500 code points without null characters.
 * The API remains authoritative for stock rules, including NEGATIVE_AVAILABLE_STOCK
 * and duplicate INITIAL_STOCK adjustments.
 */
export const validateAdjustmentForm: AdjustmentFormValidator = (values) => {
  const errors: AdjustmentFieldErrors = {};

  if (values.ingredientId.trim() === '') {
    errors.ingredientId = 'Choose an ingredient.';
  } else if (!INGREDIENT_UUID.test(values.ingredientId)) {
    errors.ingredientId = INVALID_ADJUSTMENT_INGREDIENT_ID;
  }

  const quantity = parseQuantity(values.quantity);
  if (values.quantity.trim() === '') {
    errors.quantity = 'Enter the change in on-hand quantity.';
  } else if (quantity === null) {
    errors.quantity = 'Enter the change as a number, for example 500 or -250.';
  } else if (quantity === 0) {
    errors.quantity = 'The change cannot be 0.';
  } else if (values.reason === 'INITIAL_STOCK' && quantity < 0) {
    errors.quantity = 'Opening stock must be a positive quantity.';
  }

  if (!ADJUSTMENT_REASONS.some((reason) => reason.value === values.reason)) errors.reason = 'Select a reason.';

  if (Array.from(values.note).length > NOTE_MAX_LENGTH) {
    errors.note = `Note must be ${NOTE_MAX_LENGTH} characters or fewer.`;
  } else if (values.note.includes('\0')) {
    errors.note = NOTE_CONTAINS_NULL;
  }

  return errors;
};

export function firstInvalidAdjustmentField(errors: AdjustmentFieldErrors): AdjustmentField | undefined {
  return ADJUSTMENT_FIELDS.find((field) => errors[field] !== undefined);
}

/**
 * Builds the `POST /inventory/adjustments` body from values that passed `validateAdjustmentForm`.
 * A blank note is left out; any other note is sent as entered.
 */
export function toAdjustmentInput(values: AdjustmentFormValues): StockAdjustmentInput | null {
  const quantityDelta = parseQuantity(values.quantity);
  if (quantityDelta === null || values.reason === '') return null;
  const input: StockAdjustmentInput = { ingredientId: values.ingredientId, quantityDelta, reason: values.reason };
  if (values.note.trim() !== '') input.note = values.note;
  return input;
}

export interface AdjustmentFailure {
  fields: AdjustmentFieldErrors;
  notice?: FormNotice;
  /** The stock list (and the history) should be loaded again: the stock may differ from what is shown. */
  reload: boolean;
}

const NOT_RECORDED = 'The adjustment was not recorded.';

export const BELOW_RESERVED =
  'Not allowed: on hand cannot drop below the stock reserved for pending orders. Code: NEGATIVE_AVAILABLE_STOCK.';

export const INITIAL_STOCK_RECORDED =
  'The opening stock of this ingredient is already recorded. Choose another reason, for example Physical count correction.';

/** Problem `errors[].field` of the API → form field. `ingredientId` has no input, so it goes to the notice. */
const PROBLEM_FIELD: ReadonlyMap<string, AdjustmentField> = new Map([
  ['quantityDelta', 'quantity'],
  ['reason', 'reason'],
  ['note', 'note'],
]);

/**
 * Turns a rejected `adjustStock` call into messages for the form.
 * - No answer, a 5xx answer or an unreadable answer: the adjustment may or may not be recorded, and
 *   `POST /inventory/adjustments` has no Idempotency-Key in the contract, so a retry could apply it
 *   twice. The notice says so and the screen loads the stock levels again.
 * - `409 NEGATIVE_AVAILABLE_STOCK`: message under the quantity (scr-04c); the stock levels are loaded
 *   again because the reserved stock may have changed.
 * - `409 DUPLICATE_RESOURCE`: a second `INITIAL_STOCK`; message under Reason.
 * - `404`: the ingredient is gone; notice, and the stock levels are loaded again.
 * - Problem `errors[]` (422): each message under its field for `quantityDelta`, `reason` and `note`;
 *   any other field is listed in the notice.
 * - Anything else (for example 403): a notice with the server's text and code. A `401` has already
 *   ended the session through the shared client.
 */
export function describeAdjustmentFailure(error: unknown): AdjustmentFailure {
  if (isUncertainOutcome(error)) {
    return {
      fields: {},
      reload: true,
      notice: {
        title: 'The adjustment may have been recorded.',
        detail:
          'No clear answer came back. A stock refresh has been requested. Verify the current On hand quantity and history before you try again, or the change may be applied twice.',
        code: error instanceof ApiProblemError ? error.code : undefined,
      },
    };
  }
  if (!(error instanceof ApiProblemError)) {
    return { fields: {}, reload: false, notice: { title: NOT_RECORDED, detail: 'Something went wrong. Try again.' } };
  }

  const serverText = error.problem?.detail ?? error.problem?.title ?? `The server answered with ${error.status}.`;
  if (error.code === 'NEGATIVE_AVAILABLE_STOCK') return { fields: { quantity: BELOW_RESERVED }, reload: true };
  if (error.code === 'DUPLICATE_RESOURCE') return { fields: { reason: INITIAL_STOCK_RECORDED }, reload: false };
  if (error.status === 404) {
    return {
      fields: {},
      reload: true,
      notice: { title: NOT_RECORDED, detail: `This ingredient no longer exists. ${serverText}`, code: error.code },
    };
  }

  const fields: AdjustmentFieldErrors = {};
  const unmatched: string[] = [];
  for (const fieldError of error.problem?.errors ?? []) {
    const field = PROBLEM_FIELD.get(fieldError.field);
    if (field) fields[field] ??= fieldError.message;
    else unmatched.push(`${fieldError.field}: ${fieldError.message}`);
  }
  if (Object.keys(fields).length > 0 && unmatched.length === 0) return { fields, reload: false };

  const detail = unmatched.length > 0 ? unmatched.join(' ') : serverText;
  return { fields, reload: false, notice: { title: NOT_RECORDED, detail, code: error.code } };
}
