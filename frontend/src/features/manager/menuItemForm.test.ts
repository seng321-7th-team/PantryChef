import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError, UnexpectedResponseError } from '../../api/errors';
import type { MenuItem, Problem } from '../../api/types';
import {
  describeChangeFailure,
  describeCreateFailure,
  DESCRIPTION_TOO_LONG,
  editMenuItemValues,
  firstInvalidMenuItemField,
  formatPrice,
  IN_OPEN_ORDER,
  NAME_REQUIRED,
  NAME_TOO_LONG,
  PRICE_DECIMALS,
  PRICE_NEGATIVE,
  PRICE_NOT_A_NUMBER,
  PRICE_REQUIRED,
  PRICE_TOO_HIGH,
  toMenuItemCreate,
  toMenuItemUpdate,
  toRestoreBody,
  validateMenuItemForm,
} from './menuItemForm';

const RICE = '00000000-0000-4000-8000-000000000101';
const OIL = '00000000-0000-4000-8000-000000000102';

const ITEM: MenuItem = {
  id: '00000000-0000-4000-8000-000000000301',
  name: 'Rice Bowl',
  description: 'Rice prepared to order.',
  price: 90,
  active: true,
  availablePortions: 12,
  createdAt: '2026-12-10T09:00:00Z',
  updatedAt: '2026-12-10T09:00:00Z',
};

function problem(status: number, code: string, extra: Partial<Problem> = {}) {
  return new ApiProblemError(status, { type: 'about:blank', title: code, status, code, ...extra });
}

describe('validateMenuItemForm', () => {
  const valid = { name: 'Rice Bowl', price: '90.00', description: '' };

  it('accepts a name, a price with up to two decimals and an empty description', () => {
    expect(validateMenuItemForm(valid)).toEqual({});
    expect(validateMenuItemForm({ ...valid, price: '0' })).toEqual({});
    expect(validateMenuItemForm({ ...valid, price: ' 9999999999.99 ' })).toEqual({});
    expect(validateMenuItemForm({ ...valid, price: '12.5' })).toEqual({});
  });

  it('checks the name after trimming, 1–100 characters', () => {
    expect(validateMenuItemForm({ ...valid, name: '   ' }).name).toBe(NAME_REQUIRED);
    expect(validateMenuItemForm({ ...valid, name: ` ${'a'.repeat(100)} ` })).toEqual({});
    expect(validateMenuItemForm({ ...valid, name: 'a'.repeat(101) }).name).toBe(NAME_TOO_LONG);
  });

  it.each([
    ['', PRICE_REQUIRED],
    ['abc', PRICE_NOT_A_NUMBER],
    ['-1', PRICE_NEGATIVE],
    ['90.123', PRICE_DECIMALS],
    ['1e3', PRICE_NOT_A_NUMBER],
    ['.5', PRICE_NOT_A_NUMBER],
    ['10000000000', PRICE_TOO_HIGH],
    ['9999999999.999', PRICE_DECIMALS],
  ])('rejects the price "%s"', (price, message) => {
    expect(validateMenuItemForm({ ...valid, price }).price).toBe(message);
  });

  it('limits the trimmed description to 500 characters', () => {
    expect(validateMenuItemForm({ ...valid, description: ` ${'d'.repeat(500)} ` })).toEqual({});
    expect(validateMenuItemForm({ ...valid, description: 'd'.repeat(501) }).description).toBe(DESCRIPTION_TOO_LONG);
  });

  it('finds the first invalid field in form order', () => {
    expect(firstInvalidMenuItemField({ description: 'x', price: 'y' })).toBe('price');
    expect(firstInvalidMenuItemField({})).toBeUndefined();
  });
});

describe('request bodies', () => {
  const rows = [
    { key: 'a', ingredientId: RICE, quantity: ' 100 ' },
    { key: 'b', ingredientId: OIL, quantity: '5.5' },
  ];

  it('builds MenuItemCreate with a trimmed name, a number price, active true and the lines in form order', () => {
    expect(toMenuItemCreate({ name: ' Rice Bowl ', price: '90.00', description: '  ' }, rows)).toEqual({
      name: 'Rice Bowl',
      price: 90,
      active: true,
      recipe: { lines: [{ ingredientId: RICE, quantity: 100 }, { ingredientId: OIL, quantity: 5.5 }] },
    });
    expect(toMenuItemCreate({ name: 'A', price: '1', description: ' Warm ' }, rows).description).toBe('Warm');
  });

  it('starts Edit details with the saved values and the price with two decimals', () => {
    expect(editMenuItemValues(ITEM)).toEqual({ name: 'Rice Bowl', price: '90.00', description: 'Rice prepared to order.' });
    const plain = { ...ITEM };
    delete plain.description;
    expect(editMenuItemValues(plain).description).toBe('');
  });

  it('keeps the current active flag on Save changes, so an archived item stays archived', () => {
    const values = { name: ' Rice Bowl XL ', price: '95.5', description: 'Bigger.' };
    expect(toMenuItemUpdate(values, ITEM)).toEqual({ name: 'Rice Bowl XL', description: 'Bigger.', price: 95.5, active: true });
    expect(toMenuItemUpdate(values, { ...ITEM, active: false }).active).toBe(false);
  });

  it('clears an emptied description with "", and leaves out one that was and stays empty', () => {
    expect(toMenuItemUpdate({ name: 'A', price: '1', description: ' ' }, ITEM).description).toBe('');
    const plain = { ...ITEM };
    delete plain.description;
    expect(toMenuItemUpdate({ name: 'A', price: '1', description: '' }, plain)).not.toHaveProperty('description');
  });

  it('restores with the full saved body and active true, never only { active: true }', () => {
    expect(toRestoreBody({ ...ITEM, active: false })).toEqual({ name: 'Rice Bowl', description: 'Rice prepared to order.', price: 90, active: true });
    const plain = { ...ITEM, active: false };
    delete plain.description;
    expect(toRestoreBody(plain)).toEqual({ name: 'Rice Bowl', price: 90, active: true });
  });

  it('formats prices in TRY with two decimals', () => {
    expect(formatPrice(90)).toBe('90.00 TRY');
    expect(formatPrice(12.5)).toBe('12.50 TRY');
  });
});

describe('describeCreateFailure', () => {
  it.each([
    ['no answer', new NetworkError('Network request failed')],
    ['a 503', problem(503, 'SERVICE_UNAVAILABLE')],
    ['an unreadable 201', new UnexpectedResponseError(201, 'Expected the created menu item')],
  ])('says the item may have been created after %s and warns about a second item', (_name, error) => {
    const failure = describeCreateFailure(error);
    expect(failure.uncertain).toBe(true);
    expect(failure.notice?.title).toBe('The menu item may have been created.');
    expect(failure.notice?.detail).toContain('may add a second menu item');
  });

  it('marks the lines after 422 INGREDIENT_INACTIVE', () => {
    const failure = describeCreateFailure(problem(422, 'INGREDIENT_INACTIVE', { detail: 'Not usable: x.' }));
    expect(failure.inactive).toBe(true);
    expect(failure.notice?.code).toBe('INGREDIENT_INACTIVE');
  });

  it('puts 422 field errors under the fields and the recipe lines', () => {
    const failure = describeCreateFailure(
      problem(422, 'VALIDATION_FAILED', {
        errors: [
          { field: 'name', message: 'name must not be blank' },
          { field: 'price', message: 'price must be a multiple of 0.01' },
          { field: 'recipe.lines[1].ingredientId', message: 'repeated ingredient' },
          { field: 'recipe.lines[0].quantity', message: 'must be greater than 0' },
          { field: 'recipe.lines', message: 'at least one line' },
        ],
      }),
    );
    expect(failure.fields).toEqual({ name: 'name must not be blank', price: 'price must be a multiple of 0.01' });
    expect(failure.recipe).toEqual({
      form: 'at least one line',
      rows: { 0: { quantity: 'must be greater than 0' }, 1: { ingredient: 'repeated ingredient' } },
    });
    expect(failure.notice).toBeUndefined();
  });

  it('lists unknown fields in the notice', () => {
    const failure = describeCreateFailure(problem(422, 'VALIDATION_FAILED', { errors: [{ field: 'active', message: 'must be a boolean' }] }));
    expect(failure.notice).toEqual({ title: 'The menu item was not created.', detail: 'active: must be a boolean', code: 'VALIDATION_FAILED' });
  });

  it('shows the server text and code of a 403', () => {
    const failure = describeCreateFailure(problem(403, 'FORBIDDEN', { detail: 'Only managers can create menu items.' }));
    expect(failure.notice).toEqual({ title: 'The menu item was not created.', detail: 'Only managers can create menu items.', code: 'FORBIDDEN' });
    expect(failure.uncertain).toBe(false);
  });
});

describe('describeChangeFailure', () => {
  it('shows 409 RESOURCE_IN_USE with a clear message and the code', () => {
    expect(describeChangeFailure(problem(409, 'RESOURCE_IN_USE'), 'archive')).toEqual({
      fields: {},
      reload: false,
      notice: { title: 'The menu item was not archived.', detail: IN_OPEN_ORDER, code: 'RESOURCE_IN_USE' },
    });
  });

  it('says a 404 item no longer exists and reloads the list', () => {
    const failure = describeChangeFailure(problem(404, 'RESOURCE_NOT_FOUND', { detail: 'Menu item not found.' }), 'restore');
    expect(failure.reload).toBe(true);
    expect(failure.notice?.title).toBe('The menu item was not restored.');
    expect(failure.notice?.detail).toBe('This menu item no longer exists. Menu item not found.');
  });

  it.each([
    ['save', 'The changes may have been saved.'],
    ['archive', 'The menu item may have been archived.'],
    ['restore', 'The menu item may have been restored.'],
  ] as const)('reports an unclear %s and reloads the list', (kind, title) => {
    const failure = describeChangeFailure(new UnexpectedResponseError(200, 'x'), kind);
    expect(failure).toMatchObject({ reload: true, notice: { title } });
  });

  it('puts 422 field errors of Save changes under the fields', () => {
    const failure = describeChangeFailure(problem(422, 'VALIDATION_FAILED', { errors: [{ field: 'description', message: 'too long' }] }), 'save');
    expect(failure).toEqual({ fields: { description: 'too long' }, reload: false });
  });

  it('shows the server text and code of a 403', () => {
    expect(describeChangeFailure(problem(403, 'FORBIDDEN', { title: 'Forbidden' }), 'save').notice).toEqual({
      title: 'The changes were not saved.',
      detail: 'Forbidden',
      code: 'FORBIDDEN',
    });
  });
});

describe('S4-03 menu item refresh feedback', () => {
  it.each(['save', 'archive', 'restore'] as const)(
    'does not claim successful refresh after an uncertain %s',
    (kind) => {
      const result = describeChangeFailure(new NetworkError(), kind);
      expect(result.notice?.detail).toContain('A menu list refresh has been requested.');
      expect(result.notice?.detail).not.toContain('was loaded again');
      expect(result.reload).toBe(true);
    },
  );
});
