import { ApiProblemError, isUncertainOutcome } from '../../api/errors';
import type { IngredientCreate, Unit } from '../../api/types';

/** What the New ingredient form holds. The threshold stays the raw text of the number input. */
export interface IngredientFormValues {
  name: string;
  unit: Unit;
  lowStockThreshold: string;
}

export type IngredientField = keyof IngredientFormValues;

/** One message per invalid field. An empty object means there is nothing to show. */
export type IngredientFieldErrors = Partial<Record<IngredientField, string>>;

export const INGREDIENT_FIELDS: readonly IngredientField[] = ['name', 'unit', 'lowStockThreshold'];

export const UNITS: readonly Unit[] = ['g', 'ml', 'piece'];

export const EMPTY_INGREDIENT_FORM: IngredientFormValues = {
  name: '',
  unit: 'g',
  lowStockThreshold: '',
};

export const THRESHOLD_NOT_A_NUMBER = 'Enter the low-stock threshold as a number.';

export type IngredientFormValidator = (values: IngredientFormValues) => IngredientFieldErrors;

/**
 * Client-side input validation for the New ingredient form (S3-05).
 *
 * Validates required fields and input constraints before submission.
 * Name length is checked after trimming surrounding whitespace.
 *
 * Server-side validation remains authoritative, including ingredient
 * name uniqueness and authorization.
 */
export const validateIngredientForm: IngredientFormValidator = (values) => {
  const errors: IngredientFieldErrors = {};
  const name = values.name.trim();

  if (name.length === 0) {
    errors.name = 'Name is required.';
  } else if (Array.from(name).length > 100) {
    errors.name = 'Name must be 100 characters or fewer.';
  }

  if (!UNITS.includes(values.unit)) {
    errors.unit = 'Select a valid measurement unit.';
  }

  const thresholdText = values.lowStockThreshold.trim();
  const threshold = Number(thresholdText);

  if (thresholdText === '' || !Number.isFinite(threshold)) {
    errors.lowStockThreshold = THRESHOLD_NOT_A_NUMBER;
  } else if (threshold < 0) {
    errors.lowStockThreshold = 'Must be 0 or more.';
  }

  return errors;
};

/**
 * Builds the POST /ingredients body from the form values.
 * Name and unit are sent as entered. The API normalizes the name.
 *
 * Payload construction remains separate from input validation.
 * Empty or non-finite thresholds cannot be represented as valid
 * JSON numbers and are rejected before a body is built.
 */
export function toIngredientCreate(
  values: IngredientFormValues,
): { ok: true; body: IngredientCreate } | { ok: false; errors: IngredientFieldErrors } {
  const text = values.lowStockThreshold.trim();
  const threshold = Number(text);

  if (text === '' || !Number.isFinite(threshold)) {
    return {
      ok: false,
      errors: { lowStockThreshold: THRESHOLD_NOT_A_NUMBER },
    };
  }

  return {
    ok: true,
    body: {
      name: values.name,
      unit: values.unit,
      lowStockThreshold: threshold,
    },
  };
}

export function firstInvalidField(errors: IngredientFieldErrors): IngredientField | undefined {
  return INGREDIENT_FIELDS.find((field) => errors[field] !== undefined);
}

export interface FormNotice {
  title: string;
  detail: string;
  code?: string | undefined;
}

export interface CreateFailure {
  fields: IngredientFieldErrors;
  notice?: FormNotice;
}

/** Figma scr-04f-new-ingredient-duplicate. */
export const DUPLICATE_NAME = 'An ingredient with this name already exists.';

const NOT_CREATED = 'The ingredient was not created.';

/**
 * Turns a rejected `createIngredient` call into messages for the form.
 * - `409 DUPLICATE_RESOURCE`: message under Name (scr-04f).
 * - Problem `errors[]`: each message under its field when `field` is exactly `name`, `unit` or
 *   `lowStockThreshold`. The contract only calls `field` a "JSON path", so other spellings are not
 *   guessed: they are listed above the form instead.
 * - No answer, a 5xx answer or an unreadable answer: the ingredient may or may not exist, and
 *   `POST /ingredients` has no Idempotency-Key in the contract. The inventory list of this build is
 *   sample data plus this session's results, not `GET /inventory`, so it cannot confirm the outcome.
 *   The notice relies only on the contract's unique names: a repeat that finds the ingredient
 *   already created gets `409 DUPLICATE_RESOURCE`.
 * - Anything else (for example 401 or 403): a notice with the server's text and code.
 */
export function describeCreateFailure(error: unknown): CreateFailure {
  if (isUncertainOutcome(error)) {
    return {
      fields: {},
      notice: {
        title: 'The ingredient may have been created.',
        detail: 'No clear answer came back. If you try again and it was created, the name is reported as already existing.',
        code: error instanceof ApiProblemError ? error.code : undefined,
      },
    };
  }

  if (!(error instanceof ApiProblemError)) {
    return {
      fields: {},
      notice: {
        title: NOT_CREATED,
        detail: 'Something went wrong. Try again.',
      },
    };
  }

  if (error.code === 'DUPLICATE_RESOURCE') {
    return { fields: { name: DUPLICATE_NAME } };
  }

  const fields: IngredientFieldErrors = {};
  const unmatched: string[] = [];

  for (const fieldError of error.problem?.errors ?? []) {
    const field = INGREDIENT_FIELDS.find((name) => name === fieldError.field);
    if (field && fields[field] === undefined) fields[field] = fieldError.message;
    else if (!field) unmatched.push(`${fieldError.field}: ${fieldError.message}`);
  }

  if (Object.keys(fields).length > 0 && unmatched.length === 0) return { fields };

  const detail = unmatched.length > 0 ? unmatched.join(' ') : (error.problem?.detail ?? error.message);
  return { fields, notice: { title: NOT_CREATED, detail, code: error.code } };
}
