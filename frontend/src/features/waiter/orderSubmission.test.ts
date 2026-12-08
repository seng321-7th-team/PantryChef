import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError, UnexpectedResponseError } from '../../api/errors';
import { sampleMenuItems } from '../../api/mock/sampleScreens';
import { buildOrderBody, isDefiniteRejection, rejectionView, tableLabelProblem, uncertainView } from './orderSubmission';

const menu = sampleMenuItems();
const id = (name: string) => menu.find((item) => item.name === name)!.id;

describe('buildOrderBody', () => {
  it('lists the dishes in menu order and trims the table label', () => {
    const draft = new Map([
      [id('Rice Pudding'), 2],
      [id('Menemen'), 1],
    ]);
    expect(buildOrderBody(menu, draft, '  T12 ')).toEqual({
      tableLabel: 'T12',
      items: [
        { menuItemId: id('Menemen'), quantity: 1 },
        { menuItemId: id('Rice Pudding'), quantity: 2 },
      ],
    });
  });

  it('leaves out an empty table label', () => {
    expect(buildOrderBody(menu, new Map([[id('Menemen'), 1]]), '   ')).toEqual({
      items: [{ menuItemId: id('Menemen'), quantity: 1 }],
    });
  });
});

describe('tableLabelProblem', () => {
  it('allows 20 characters and counts code points, not UTF-16 units', () => {
    expect(tableLabelProblem('x'.repeat(20))).toBeNull();
    expect(tableLabelProblem('🍕'.repeat(20))).toBeNull();
    expect(tableLabelProblem(` ${'x'.repeat(20)} `)).toBeNull();
    expect(tableLabelProblem('x'.repeat(21))).toBe('Use at most 20 characters for the table.');
  });
});

describe('outcome of a failed send', () => {
  const problem = (status: number, code: string) => new ApiProblemError(status, { type: 'about:blank', title: 't', status, code });

  it.each([
    ['409 INSUFFICIENT_STOCK', problem(409, 'INSUFFICIENT_STOCK'), true],
    ['422 MENU_ITEM_UNAVAILABLE', problem(422, 'MENU_ITEM_UNAVAILABLE'), true],
    ['404 that is not JSON', new UnexpectedResponseError(404, 'x'), true],
    ['500', problem(500, 'INTERNAL_ERROR'), false],
    ['503', problem(503, 'SERVICE_UNAVAILABLE'), false],
    ['no answer', new NetworkError(), false],
    ['unreadable 201', new UnexpectedResponseError(201, 'x'), false],
    ['an unknown error', new TypeError('x'), false],
  ])('%s: definite rejection as in the table', (_name, error, definite) => {
    expect(isDefiniteRejection(error)).toBe(definite);
  });

  it('lists the shortages of INSUFFICIENT_STOCK', () => {
    const error = new ApiProblemError(409, {
      type: 'about:blank',
      title: 'Insufficient stock',
      status: 409,
      code: 'INSUFFICIENT_STOCK',
      shortages: [{ ingredientId: 'i', ingredientName: 'Minced beef', unit: 'g', required: 600, available: 500 }],
    });
    expect(rejectionView(error)).toEqual({
      title: 'Order not sent: not enough stock',
      detail: 'Stock changed while you were ordering. Nothing was reserved; change the order and send it again.',
      code: 'INSUFFICIENT_STOCK',
      lines: ['Minced beef: needs 600 g, only 500 g available.'],
    });
  });

  it('shows field errors of other rejections', () => {
    const error = new ApiProblemError(422, {
      type: 'about:blank',
      title: 'Validation failed',
      status: 422,
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'tableLabel', message: 'must be at most 20 characters' }],
    });
    expect(rejectionView(error)).toMatchObject({
      title: 'Order not sent',
      detail: 'Validation failed',
      code: 'VALIDATION_FAILED',
      lines: ['tableLabel: must be at most 20 characters'],
    });
  });

  it('says an unclear result may already be in the kitchen, and that a Retry is not guaranteed to be free of duplicates', () => {
    const detail = uncertainView(new NetworkError()).detail;
    expect(detail).toMatch(/^There was no answer from the server\. It may already be in the kitchen\./);
    expect(detail).toContain('Retry sends exactly the same order again.');
    expect(detail).toContain('a second order is possible');
    expect(detail).not.toMatch(/doesn't create it twice|safe/i);
    expect(uncertainView(problem(503, 'SERVICE_UNAVAILABLE'))).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
});
