import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError, UnexpectedResponseError } from '../../api/errors';
import {
  BELOW_RESERVED,
  describeAdjustmentFailure,
  emptyAdjustmentForm,
  INITIAL_STOCK_RECORDED,
  INVALID_ADJUSTMENT_INGREDIENT_ID,
  NOTE_CONTAINS_NULL,
  ADJUSTMENT_REASONS,
  firstInvalidAdjustmentField,
  parseQuantity,
  toAdjustmentInput,
  validateAdjustmentForm,
  type AdjustmentFormValues,
} from './adjustmentForm';

const ID = '00000000-0000-4000-8000-000000000501';

function form(values: Partial<AdjustmentFormValues>): AdjustmentFormValues {
  return { ...emptyAdjustmentForm(ID), ...values };
}

const problem = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  new ApiProblemError(status, { type: 'about:blank', title: code, status, code, ...extra });

describe('parseQuantity', () => {
  it.each([
    ['5000', 5000],
    ['+5000', 5000],
    ['-250', -250],
    [' 12.5 ', 12.5],
    ['.5', 0.5],
    ['3.', 3],
  ])('reads %j as %d', (text, value) => {
    expect(parseQuantity(text)).toBe(value);
  });

  it.each(['', '-', '1,5', '1e3', '0x10', 'Infinity', '5 g', '--1'])('rejects %j', (text) => {
    expect(parseQuantity(text)).toBeNull();
  });
});

describe('validateAdjustmentForm', () => {
  it('accepts a positive or negative change with a reason', () => {
    expect(validateAdjustmentForm(form({ quantity: '+5000', reason: 'PURCHASE_RECEIVED' }))).toEqual({});
    expect(validateAdjustmentForm(form({ quantity: '-250', reason: 'WASTE', note: 'Spoiled' }))).toEqual({});
  });

  it('requires a quantity and a reason', () => {
    expect(validateAdjustmentForm(form({}))).toEqual({
      quantity: 'Enter the change in on-hand quantity.',
      reason: 'Select a reason.',
    });
  });

  it('rejects text that is not a number, and 0', () => {
    expect(validateAdjustmentForm(form({ quantity: '1,5', reason: 'OTHER' })).quantity).toBe(
      'Enter the change as a number, for example 500 or -250.',
    );
    expect(validateAdjustmentForm(form({ quantity: '-0', reason: 'OTHER' })).quantity).toBe('The change cannot be 0.');
  });

  it('requires a positive change for INITIAL_STOCK only', () => {
    expect(validateAdjustmentForm(form({ quantity: '-1', reason: 'INITIAL_STOCK' })).quantity).toBe(
      'Opening stock must be a positive quantity.',
    );
    expect(validateAdjustmentForm(form({ quantity: '1', reason: 'INITIAL_STOCK' }))).toEqual({});
    expect(validateAdjustmentForm(form({ quantity: '-1', reason: 'PHYSICAL_COUNT_CORRECTION' }))).toEqual({});
  });

  it('rejects a reason outside the contract enum', () => {
    expect(validateAdjustmentForm(form({ quantity: '1', reason: 'THEFT' as never })).reason).toBe('Select a reason.');
  });

  it('counts the note in code points, up to 500', () => {
    expect(validateAdjustmentForm(form({ quantity: '1', reason: 'OTHER', note: '😀'.repeat(500) }))).toEqual({});
    expect(validateAdjustmentForm(form({ quantity: '1', reason: 'OTHER', note: 'a'.repeat(501) })).note).toBe(
      'Note must be 500 characters or fewer.',
    );
  });

  it('requires the ingredient', () => {
    expect(validateAdjustmentForm({ ...form({ quantity: '1', reason: 'OTHER' }), ingredientId: '' }).ingredientId).toBe(
      'Choose an ingredient.',
    );
  });
});

describe('toAdjustmentInput', () => {
  it('builds the body with a number and leaves a blank note out', () => {
    expect(toAdjustmentInput(form({ quantity: '+5000', reason: 'PURCHASE_RECEIVED', note: '   ' }))).toEqual({
      ingredientId: ID,
      quantityDelta: 5000,
      reason: 'PURCHASE_RECEIVED',
    });
    expect(toAdjustmentInput(form({ quantity: '-2.5', reason: 'WASTE', note: ' Dropped ' }))).toEqual({
      ingredientId: ID,
      quantityDelta: -2.5,
      reason: 'WASTE',
      note: ' Dropped ',
    });
  });

  it('returns null without a number or a reason', () => {
    expect(toAdjustmentInput(form({ quantity: 'x', reason: 'WASTE' }))).toBeNull();
    expect(toAdjustmentInput(form({ quantity: '1' }))).toBeNull();
  });
});

describe('describeAdjustmentFailure', () => {
  it.each([
    ['no answer', new NetworkError()],
    ['a 500 answer', problem(500, 'INTERNAL_ERROR')],
    ['a 503 answer', problem(503, 'SERVICE_UNAVAILABLE')],
    ['an unreadable 201', new UnexpectedResponseError(201, 'Expected the recorded stock movement')],
  ])('reports %s as possibly recorded and asks for a reload', (_label, error) => {
    const failure = describeAdjustmentFailure(error);
    expect(failure.reload).toBe(true);
    expect(failure.fields).toEqual({});
    expect(failure.notice?.title).toBe('The adjustment may have been recorded.');
    expect(failure.notice?.detail).toContain('the change may be applied twice');
  });

  it('puts NEGATIVE_AVAILABLE_STOCK under the quantity and reloads', () => {
    expect(describeAdjustmentFailure(problem(409, 'NEGATIVE_AVAILABLE_STOCK'))).toEqual({
      fields: { quantity: BELOW_RESERVED },
      reload: true,
    });
  });

  it('puts a second INITIAL_STOCK under the reason', () => {
    expect(describeAdjustmentFailure(problem(409, 'DUPLICATE_RESOURCE'))).toEqual({
      fields: { reason: INITIAL_STOCK_RECORDED },
      reload: false,
    });
  });

  it('reports 404 as a removed ingredient and reloads', () => {
    const failure = describeAdjustmentFailure(problem(404, 'RESOURCE_NOT_FOUND', { detail: 'Ingredient x was not found.' }));
    expect(failure.reload).toBe(true);
    expect(failure.notice).toEqual({
      title: 'The adjustment was not recorded.',
      detail: 'This ingredient no longer exists. Ingredient x was not found.',
      code: 'RESOURCE_NOT_FOUND',
    });
  });

  it('maps 422 field errors to the form fields', () => {
    const error = problem(422, 'VALIDATION_FAILED', {
      errors: [
        { field: 'quantityDelta', message: 'quantityDelta must be a non-zero number' },
        { field: 'reason', message: 'reason must be one of the allowed values' },
        { field: 'note', message: 'note must be at most 500 characters' },
      ],
    });
    expect(describeAdjustmentFailure(error)).toEqual({
      fields: {
        quantity: 'quantityDelta must be a non-zero number',
        reason: 'reason must be one of the allowed values',
        note: 'note must be at most 500 characters',
      },
      reload: false,
    });
  });

  it('lists 422 errors of fields without an input in the notice', () => {
    const error = problem(422, 'VALIDATION_FAILED', {
      errors: [
        { field: 'ingredientId', message: 'ingredientId must be a UUID' },
        { field: 'constructor', message: 'odd' },
        { field: 'quantityDelta', message: 'bad' },
      ],
    });
    const failure = describeAdjustmentFailure(error);
    expect(failure.fields).toEqual({ quantity: 'bad' });
    expect(failure.notice).toEqual({
      title: 'The adjustment was not recorded.',
      detail: 'ingredientId: ingredientId must be a UUID constructor: odd',
      code: 'VALIDATION_FAILED',
    });
  });

  it('shows the server text and code for 403', () => {
    const failure = describeAdjustmentFailure(problem(403, 'FORBIDDEN', { detail: 'Managers only.' }));
    expect(failure).toEqual({
      fields: {},
      reload: false,
      notice: { title: 'The adjustment was not recorded.', detail: 'Managers only.', code: 'FORBIDDEN' },
    });
  });

  it('reports an unknown error as not recorded', () => {
    expect(describeAdjustmentFailure(new Error('boom')).notice).toEqual({
      title: 'The adjustment was not recorded.',
      detail: 'Something went wrong. Try again.',
    });
  });
});


describe('S3-05 additional adjustment validation', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    'accepts UUID version %i',
    (version) => {
      expect(validateAdjustmentForm(form({
        ingredientId: `12345678-abcd-${version}123-8abc-123456789abc`,
        quantity: '1',
        reason: 'OTHER',
      }))).toEqual({});
    },
  );

  it.each([
    '00000000-0000-0000-0000-000000000000',
    'ffffffff-ffff-ffff-ffff-ffffffffffff',
    '12345678-ABCD-4123-BABC-123456789ABC',
  ])('accepts backend-compatible identifier %s', (ingredientId) => {
    expect(validateAdjustmentForm(form({
      ingredientId,
      quantity: '1',
      reason: 'OTHER',
    }))).toEqual({});
  });

  it.each([
    'not-a-uuid',
    '12345678-abcd-9123-8abc-123456789abc',
    '12345678-abcd-4123-7abc-123456789abc',
    '12345678-abcd-4123-8abc-123456789ab',
    ' 12345678-abcd-4123-8abc-123456789abc ',
  ])('rejects malformed identifier %s', (ingredientId) => {
    expect(validateAdjustmentForm(form({
      ingredientId,
      quantity: '1',
      reason: 'OTHER',
    })).ingredientId).toBe(INVALID_ADJUSTMENT_INGREDIENT_ID);
  });

  it('rejects a whitespace-only ingredient identifier', () => {
    expect(validateAdjustmentForm(form({
      ingredientId: '   ',
      quantity: '1',
      reason: 'OTHER',
    })).ingredientId).toBe('Choose an ingredient.');
  });

  it.each([
    '\0',
    'before\0after',
    'text\0',
  ])('rejects a note containing a null character', (note) => {
    expect(validateAdjustmentForm(form({
      quantity: '1',
      reason: 'OTHER',
      note,
    })).note).toBe(NOTE_CONTAINS_NULL);
  });

  it('accepts exactly 500 Unicode code points', () => {
    expect(validateAdjustmentForm(form({
      quantity: '1',
      reason: 'OTHER',
      note: 'a'.repeat(499) + '😀',
    }))).toEqual({});
  });

  it('rejects 501 Unicode code points', () => {
    expect(validateAdjustmentForm(form({
      quantity: '1',
      reason: 'OTHER',
      note: '😀'.repeat(501),
    })).note).toBe('Note must be 500 characters or fewer.');
  });

  it.each(['0', '+0', '-0', '0.000', '-0.0'])(
    'rejects zero quantity %s',
    (quantity) => {
      expect(validateAdjustmentForm(form({
        quantity,
        reason: 'OTHER',
      })).quantity).toBe('The change cannot be 0.');
    },
  );

  it('rejects decimal text that overflows to Infinity', () => {
    expect(parseQuantity('9'.repeat(400))).toBeNull();
  });

  it('accepts a positive fractional opening stock quantity', () => {
    expect(validateAdjustmentForm(form({
      quantity: '0.25',
      reason: 'INITIAL_STOCK',
    }))).toEqual({});
  });

  it.each(ADJUSTMENT_REASONS.map(({ value }) => value))(
    'accepts the contract reason %s with a positive quantity',
    (reason) => {
      expect(validateAdjustmentForm(form({
        quantity: '1',
        reason,
      }))).toEqual({});
    },
  );

  it('prioritizes the ingredient identifier error', () => {
    expect(firstInvalidAdjustmentField({
      ingredientId: 'invalid',
      quantity: 'invalid',
      reason: 'invalid',
      note: 'invalid',
    })).toBe('ingredientId');
  });

  it('prioritizes quantity before reason and note', () => {
    expect(firstInvalidAdjustmentField({
      quantity: 'invalid',
      reason: 'invalid',
      note: 'invalid',
    })).toBe('quantity');
  });

  it('prioritizes reason before note', () => {
    expect(firstInvalidAdjustmentField({
      reason: 'invalid',
      note: 'invalid',
    })).toBe('reason');
  });

  it('returns note when it is the only invalid field', () => {
    expect(firstInvalidAdjustmentField({
      note: 'invalid',
    })).toBe('note');
  });

  it('returns undefined for a valid form', () => {
    expect(firstInvalidAdjustmentField({})).toBeUndefined();
  });

  it('does not claim that an uncertain-outcome refresh has succeeded', () => {
    const failure = describeAdjustmentFailure(new NetworkError());

    expect(failure.reload).toBe(true);
    expect(failure.notice?.detail).toContain(
      'A stock refresh has been requested.',
    );
    expect(failure.notice?.detail).not.toContain(
      'The stock levels were loaded again',
    );
    expect(failure.notice?.detail).toContain(
      'the change may be applied twice',
    );
  });
});
