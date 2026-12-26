import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError, UnexpectedResponseError } from '../../api/errors';
import type { InventoryItem } from '../../api/types';
import { DUPLICATE_NAME, validateIngredientForm } from './ingredientForm';
import {
  describeDeactivateFailure,
  describeEditFailure,
  editFormValues,
  toIngredientUpdate,
  UNIT_IN_USE,
  unitLocked,
} from './ingredientEditForm';

const row: InventoryItem = {
  ingredientId: '00000000-0000-4000-8000-000000000501',
  ingredientName: 'Rice',
  ingredientActive: true,
  unit: 'g',
  onHand: 0,
  reserved: 0,
  available: 0,
  lowStockThreshold: 5000,
  lowStock: true,
  updatedAt: '2026-12-10T09:00:00Z',
};

const problem = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  new ApiProblemError(status, { type: 'about:blank', title: code, status, code, ...extra });

describe('ingredient edit form', () => {
  it('starts from the row as loaded', () => {
    expect(editFormValues(row)).toEqual({ name: 'Rice', unit: 'g', lowStockThreshold: '5000' });
  });

  it('locks the unit while the row shows stock or reservations', () => {
    expect(unitLocked(row)).toBe(false);
    expect(unitLocked({ ...row, onHand: 1 })).toBe(true);
    expect(unitLocked({ ...row, reserved: 1 })).toBe(true);
  });

  it('builds the full PUT body with the given active flag, and the name as entered', () => {
    expect(toIngredientUpdate({ name: ' Basmati ', unit: 'ml', lowStockThreshold: '0' }, false)).toEqual({
      ok: true,
      body: { name: ' Basmati ', unit: 'ml', lowStockThreshold: 0, active: false },
    });
    expect(toIngredientUpdate({ name: 'Rice', unit: 'g', lowStockThreshold: '' }, true)).toMatchObject({ ok: false });
  });

  it('checks only the contract rules: name 1–100 after trimming, a known unit, a threshold of at least 0', () => {
    expect(validateIngredientForm({ name: 'Rice', unit: 'g', lowStockThreshold: '0' })).toEqual({});
    expect(validateIngredientForm({ name: '   ', unit: 'g', lowStockThreshold: '1' })).toHaveProperty('name');
    expect(validateIngredientForm({ name: 'a'.repeat(101), unit: 'g', lowStockThreshold: '1' })).toHaveProperty('name');
    expect(validateIngredientForm({ name: 'Rice', unit: 'kg' as never, lowStockThreshold: '1' })).toHaveProperty('unit');
    expect(validateIngredientForm({ name: 'Rice', unit: 'g', lowStockThreshold: '-1' })).toHaveProperty('lowStockThreshold');
  });
});

describe('describeEditFailure', () => {
  it('puts 409 DUPLICATE_RESOURCE under Name', () => {
    expect(describeEditFailure(problem(409, 'DUPLICATE_RESOURCE'))).toEqual({ fields: { name: DUPLICATE_NAME }, reload: false });
  });

  it('puts 409 RESOURCE_IN_USE under Unit and reloads the stock levels', () => {
    expect(describeEditFailure(problem(409, 'RESOURCE_IN_USE'))).toEqual({ fields: { unit: UNIT_IN_USE }, reload: true });
  });

  it('maps 422 field errors and lists other fields in the notice', () => {
    expect(
      describeEditFailure(problem(422, 'VALIDATION_FAILED', { errors: [{ field: 'lowStockThreshold', message: 'must be at least 0' }] })),
    ).toEqual({ fields: { lowStockThreshold: 'must be at least 0' }, reload: false });
    const failure = describeEditFailure(
      problem(422, 'VALIDATION_FAILED', { errors: [{ field: 'name', message: 'bad' }, { field: 'active', message: 'must be a boolean' }] }),
    );
    expect(failure.fields).toEqual({ name: 'bad' });
    expect(failure.notice).toEqual({ title: 'The changes were not saved.', detail: 'active: must be a boolean', code: 'VALIDATION_FAILED' });
  });

  it('reports 404 as a removed ingredient and reloads', () => {
    expect(describeEditFailure(problem(404, 'RESOURCE_NOT_FOUND', { detail: 'Ingredient x was not found.' }))).toEqual({
      fields: {},
      reload: true,
      notice: { title: 'The changes were not saved.', detail: 'This ingredient no longer exists. Ingredient x was not found.', code: 'RESOURCE_NOT_FOUND' },
    });
  });

  it('shows 403 with the server text and code', () => {
    expect(describeEditFailure(problem(403, 'FORBIDDEN', { detail: 'Managers only.' }))).toEqual({
      fields: {},
      reload: false,
      notice: { title: 'The changes were not saved.', detail: 'Managers only.', code: 'FORBIDDEN' },
    });
  });

  it.each([
    ['no answer', new NetworkError()],
    ['a 503', problem(503, 'SERVICE_UNAVAILABLE')],
    ['an unreadable 200', new UnexpectedResponseError(200, 'Expected the updated ingredient')],
  ])('says the change may have been saved after %s, and reloads', (_label, error) => {
    const failure = describeEditFailure(error);
    expect(failure.reload).toBe(true);
    expect(failure.notice?.title).toBe('The changes may have been saved.');
  });
});

describe('describeDeactivateFailure', () => {
  it('says it may have been deactivated after an unclear answer, and reloads', () => {
    const failure = describeDeactivateFailure(new NetworkError());
    expect(failure).toMatchObject({ reload: true, notice: { title: 'The ingredient may have been deactivated.' } });
  });

  it('reports 404 and reloads; other answers show the server text and code', () => {
    expect(describeDeactivateFailure(problem(404, 'RESOURCE_NOT_FOUND'))).toMatchObject({
      reload: true,
      notice: { title: 'The ingredient was not deactivated.', code: 'RESOURCE_NOT_FOUND' },
    });
    expect(describeDeactivateFailure(problem(403, 'FORBIDDEN', { detail: 'Managers only.' }))).toEqual({
      fields: {},
      reload: false,
      notice: { title: 'The ingredient was not deactivated.', detail: 'Managers only.', code: 'FORBIDDEN' },
    });
  });
});

describe('S4-03 ingredient refresh feedback', () => {
  it('does not report a requested refresh as completed', () => {
    const result = describeEditFailure(new NetworkError());
    expect(result.notice?.detail).toContain('A stock refresh has been requested.');
    expect(result.notice?.detail).not.toContain('were loaded again');
    expect(result.reload).toBe(true);
  });

  it('keeps deactivation outcome uncertain until verified', () => {
    const result = describeDeactivateFailure(new NetworkError());
    expect(result.notice?.detail).toContain('A stock refresh has been requested.');
    expect(result.reload).toBe(true);
  });
});
