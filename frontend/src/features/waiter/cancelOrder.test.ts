import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError, UnexpectedResponseError } from '../../api/errors';
import { figmaSampleOrders } from '../../api/mock/sampleOrders';
import type { Order } from '../../api/types';
import {
  attemptFor,
  cancelKindOf,
  describeCancelFailure,
  REASON_LENGTH,
  REASON_REQUIRED,
  reasonProblem,
  toCancelUpdate,
} from './cancelOrder';

const base = figmaSampleOrders()[0]!;
const order = (status: Order['status']): Order => ({ ...base, status, orderNumber: 1042 });
const problem = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  new ApiProblemError(status, { type: 'about:blank', title: code, status, code, ...extra });

describe('cancel kind and reason', () => {
  it('cancels Pending normally and Preparing or Ready late; nothing else', () => {
    expect(cancelKindOf(order('PENDING'))).toBe('normal');
    expect(cancelKindOf(order('PREPARING'))).toBe('late');
    expect(cancelKindOf(order('READY'))).toBe('late');
    expect(cancelKindOf(order('CANCELLED'))).toBeNull();
  });

  it('lets a normal cancellation go without a reason, but needs one for a late one', () => {
    expect(reasonProblem('', 'normal')).toBeUndefined();
    expect(reasonProblem('   ', 'normal')).toBeUndefined();
    expect(reasonProblem('', 'late')).toBe(REASON_REQUIRED);
    expect(reasonProblem('   ', 'late')).toBe(REASON_REQUIRED);
  });

  it('checks 3–500 characters, counted as code points, when a reason is given', () => {
    expect(reasonProblem('ab', 'normal')).toBe(REASON_LENGTH);
    expect(reasonProblem('abc', 'late')).toBeUndefined();
    expect(reasonProblem('😀😀😀', 'late')).toBeUndefined();
    expect(reasonProblem('a'.repeat(500), 'late')).toBeUndefined();
    expect(reasonProblem('a'.repeat(501), 'late')).toBe(REASON_LENGTH);
  });

  it('sends the reason as entered, and leaves a blank one out', () => {
    expect(toCancelUpdate('')).toEqual({ status: 'CANCELLED' });
    expect(toCancelUpdate('  ')).toEqual({ status: 'CANCELLED' });
    expect(toCancelUpdate(' Customer left ')).toEqual({ status: 'CANCELLED', reason: ' Customer left ' });
  });
});

describe('attemptFor (Idempotency-Key per logical request)', () => {
  let n = 0;
  const createKey = () => `key-${++n}`;

  it('reuses the key for the same order and body, and makes a new one when the body or order changes', () => {
    const first = attemptFor(null, 'o-1', { status: 'CANCELLED' }, createKey);
    expect(attemptFor(first, 'o-1', { status: 'CANCELLED' }, createKey)).toBe(first);
    const withReason = attemptFor(first, 'o-1', { status: 'CANCELLED', reason: 'Left early' }, createKey);
    expect(withReason.key).not.toBe(first.key);
    expect(attemptFor(withReason, 'o-2', { status: 'CANCELLED', reason: 'Left early' }, createKey).key).not.toBe(withReason.key);
  });
});

describe('describeCancelFailure', () => {
  const pending = order('PENDING');

  it.each([
    ['no answer', new NetworkError()],
    ['a 503', problem(503, 'SERVICE_UNAVAILABLE')],
    ['an unreadable 200', new UnexpectedResponseError(200, 'not JSON')],
  ])('offers Retry after %s and reads the list again', (_label, error) => {
    const failure = describeCancelFailure(error, pending);
    expect(failure).toMatchObject({ unclear: true, refresh: true, notice: { title: "We couldn't confirm the cancellation." } });
    expect(failure.notice!.detail).toContain('The cancellation may have been recorded. A refresh of the list was requested.');
    expect(failure.notice!.detail).toContain("Closing this dialog doesn't undo a cancellation that went through.");
  });

  it('says the status changed for 409 INVALID_STATUS_TRANSITION and that a refresh was requested, not done', () => {
    const failure = describeCancelFailure(problem(409, 'INVALID_STATUS_TRANSITION'), pending);
    expect(failure).toMatchObject({
      refresh: true,
      panelAlert: { title: 'Order #1042 could not be cancelled.', code: 'INVALID_STATUS_TRANSITION' },
    });
    expect(failure.panelAlert!.detail).toContain('A refresh of the list was requested.');
    expect(failure.panelAlert!.detail).not.toMatch(/shows it as it is now/);
  });

  it('asks for a manager for 403 LATE_CANCEL_NOT_PERMITTED (scr-05c)', () => {
    expect(describeCancelFailure(problem(403, 'LATE_CANCEL_NOT_PERMITTED'), order('PREPARING'))).toMatchObject({
      refresh: true,
      panelAlert: {
        title: "You can't cancel order #1042 because the kitchen has already started it.",
        detail: 'Ask a manager to cancel it. A refresh of the list was requested.',
        code: 'LATE_CANCEL_NOT_PERMITTED',
      },
    });
  });

  it('turns the dialog into a late cancellation for 422 CANCELLATION_REASON_REQUIRED', () => {
    expect(describeCancelFailure(problem(422, 'CANCELLATION_REASON_REQUIRED'), pending)).toMatchObject({
      becameLate: true,
      refresh: true,
      reasonError: expect.stringContaining('a reason is required'),
    });
  });

  it('puts a 422 VALIDATION_FAILED reason error under Reason', () => {
    const failure = describeCancelFailure(
      problem(422, 'VALIDATION_FAILED', { errors: [{ field: 'reason', message: 'reason must be at least 3 characters' }] }),
      pending,
    );
    expect(failure).toMatchObject({ reasonError: 'reason must be at least 3 characters', refresh: false });
    expect(failure.notice).toBeUndefined();
  });

  it('drops the key after 422 IDEMPOTENCY_KEY_REUSED', () => {
    expect(describeCancelFailure(problem(422, 'IDEMPOTENCY_KEY_REUSED'), pending)).toMatchObject({ dropKey: true, notice: { code: 'IDEMPOTENCY_KEY_REUSED' } });
  });

  it('says a 404 order is gone, and shows other answers with their text and code', () => {
    expect(describeCancelFailure(problem(404, 'RESOURCE_NOT_FOUND', { detail: 'Order x was not found.' }), pending)).toMatchObject({
      refresh: true,
      panelAlert: { title: 'Order #1042 no longer exists.', detail: 'Order x was not found. A refresh of the list was requested.' },
    });
    expect(describeCancelFailure(problem(403, 'FORBIDDEN', { detail: 'Chefs cannot cancel.' }), pending)).toMatchObject({
      refresh: false,
      notice: { title: 'The order was not cancelled.', detail: 'Chefs cannot cancel.', code: 'FORBIDDEN' },
    });
  });
});
