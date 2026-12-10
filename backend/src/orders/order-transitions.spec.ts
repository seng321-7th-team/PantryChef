import type { AuthenticatedUser } from '../auth/authenticated-user';
import { ProblemException } from '../common/problem/problem-details';
import type { OrderStatus, Role } from '../database/database.types';
import { decideTransition, type OrderStatusTarget, type RequestedTransition } from './order-transitions';

const USER_ID = '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01';

function user(role: Role, permissions: AuthenticatedUser['permissions'] = []): AuthenticatedUser {
  return { id: USER_ID, role, permissions };
}

function order(status: OrderStatus) {
  return { orderNumber: '1042', status };
}

function problemOf(call: () => unknown): ProblemException {
  try {
    call();
  } catch (error) {
    if (error instanceof ProblemException) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected a ProblemException');
}

const STATUSES: OrderStatus[] = ['PENDING', 'PREPARING', 'READY', 'CANCELLED'];

describe('decideTransition (S3-17, S3-18)', () => {
  it('lets a chef start the preparation of a PENDING order', () => {
    expect(decideTransition(user('CHEF'), order('PENDING'), { status: 'PREPARING' })).toEqual({
      kind: 'START_PREPARATION',
      from: 'PENDING',
      to: 'PREPARING',
    });
  });

  it('lets a chef mark a PREPARING order ready', () => {
    expect(decideTransition(user('CHEF'), order('PREPARING'), { status: 'READY' })).toEqual({
      kind: 'MARK_READY',
      from: 'PREPARING',
      to: 'READY',
    });
  });

  it('keeps an optional reason of a chef transition for the status history', () => {
    expect(decideTransition(user('CHEF'), order('PENDING'), { status: 'PREPARING', reason: 'Rush order' })).toMatchObject({
      kind: 'START_PREPARATION',
      reason: 'Rush order',
    });
  });

  describe('403 FORBIDDEN (step 4): a role that may never request the target', () => {
    const cases: Array<[Role, OrderStatusTarget]> = [
      ['WAITER', 'PREPARING'],
      ['WAITER', 'READY'],
      ['MANAGER', 'PREPARING'],
      ['MANAGER', 'READY'],
      ['CHEF', 'CANCELLED'],
    ];

    it.each(cases)('%s requesting %s gets 403 FORBIDDEN in every order status', (role, target) => {
      for (const status of STATUSES) {
        const problem = problemOf(() => decideTransition(user(role, ['ORDER_LATE_CANCEL']), order(status), { status: target }));
        expect([problem.getStatus(), problem.code]).toEqual([403, 'FORBIDDEN']);
      }
    });

    it('comes before 409: a chef cancelling an already CANCELLED order gets 403, not 409', () => {
      const problem = problemOf(() => decideTransition(user('CHEF'), order('CANCELLED'), { status: 'CANCELLED', reason: 'Twice' }));

      expect(problem.toProblem()).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    });
  });

  describe('409 INVALID_STATUS_TRANSITION (step 5): a chef target the status does not allow', () => {
    const invalid: Array<[OrderStatus, OrderStatusTarget]> = [
      ['PREPARING', 'PREPARING'],
      ['READY', 'PREPARING'],
      ['CANCELLED', 'PREPARING'],
      ['PENDING', 'READY'],
      ['READY', 'READY'],
      ['CANCELLED', 'READY'],
    ];

    it.each(invalid)('an order in %s cannot change to %s', (status, target) => {
      const problem = problemOf(() => decideTransition(user('CHEF'), order(status), { status: target }));

      expect(problem.toProblem()).toMatchObject({
        type: '/problems/invalid-status-transition',
        title: 'Invalid status transition',
        status: 409,
        code: 'INVALID_STATUS_TRANSITION',
      });
    });

    it('says that stock was not deducted again for a repeated PREPARING request, as the contract example', () => {
      const problem = problemOf(() => decideTransition(user('CHEF'), order('PREPARING'), { status: 'PREPARING' }));

      expect(problem.toProblem().detail).toBe('Order 1042 is already PREPARING; stock was not deducted again.');
    });

    it('names the current and the requested status otherwise', () => {
      expect(problemOf(() => decideTransition(user('CHEF'), order('PENDING'), { status: 'READY' })).toProblem().detail).toBe(
        'Order 1042 is PENDING; it cannot change to READY.',
      );
      expect(problemOf(() => decideTransition(user('CHEF'), order('READY'), { status: 'READY' })).toProblem().detail).toBe(
        'Order 1042 is already READY.',
      );
    });
  });

  describe('cancellation (S3-18)', () => {
    it.each<Role>(['WAITER', 'MANAGER'])('lets %s cancel a PENDING order, with or without a reason', (role) => {
      expect(decideTransition(user(role), order('PENDING'), { status: 'CANCELLED' })).toEqual({
        kind: 'CANCEL_PENDING',
        from: 'PENDING',
        to: 'CANCELLED',
      });
      expect(decideTransition(user(role), order('PENDING'), { status: 'CANCELLED', reason: 'Wrong table' })).toEqual({
        kind: 'CANCEL_PENDING',
        from: 'PENDING',
        to: 'CANCELLED',
        reason: 'Wrong table',
      });
    });

    it.each<[string, AuthenticatedUser, 'PREPARING' | 'READY']>([
      ['a manager', user('MANAGER'), 'PREPARING'],
      ['a manager', user('MANAGER'), 'READY'],
      ['a waiter with ORDER_LATE_CANCEL', user('WAITER', ['ORDER_LATE_CANCEL']), 'PREPARING'],
      ['a waiter with ORDER_LATE_CANCEL', user('WAITER', ['ORDER_LATE_CANCEL']), 'READY'],
    ])('lets %s cancel a %s order late, with a reason', (_who, caller, from) => {
      expect(decideTransition(caller, order(from), { status: 'CANCELLED', reason: 'Customer left' })).toEqual({
        kind: 'CANCEL_LATE',
        from,
        to: 'CANCELLED',
        reason: 'Customer left',
      });
    });

    it.each<Role>(['WAITER', 'MANAGER'])('409 for %s cancelling a CANCELLED order, permission or not', (role) => {
      const problem = problemOf(() => decideTransition(user(role, ['ORDER_LATE_CANCEL']), order('CANCELLED'), { status: 'CANCELLED', reason: 'Twice' }));

      expect(problem.toProblem()).toMatchObject({ status: 409, code: 'INVALID_STATUS_TRANSITION', detail: 'Order 1042 is already CANCELLED.' });
    });

    it.each<OrderStatus>(['PREPARING', 'READY'])('403 LATE_CANCEL_NOT_PERMITTED for a waiter without the permission, order %s', (from) => {
      const withReason = problemOf(() => decideTransition(user('WAITER'), order(from), { status: 'CANCELLED', reason: 'Customer left' }));
      const withoutReason = problemOf(() => decideTransition(user('WAITER'), order(from), { status: 'CANCELLED' }));

      for (const problem of [withReason, withoutReason]) {
        expect(problem.toProblem()).toEqual({
          type: '/problems/late-cancel-not-permitted',
          title: 'Late cancellation not permitted',
          status: 403,
          code: 'LATE_CANCEL_NOT_PERMITTED',
          detail: 'Only a manager or a waiter with ORDER_LATE_CANCEL may cancel an order in PREPARING or READY.',
        });
      }
    });

    it('the permission does nothing for a chef: 403 FORBIDDEN', () => {
      const problem = problemOf(() => decideTransition(user('CHEF', ['ORDER_LATE_CANCEL']), order('READY'), { status: 'CANCELLED', reason: 'Burnt' }));

      expect(problem.code).toBe('FORBIDDEN');
    });

    it.each<[string, AuthenticatedUser]>([
      ['a manager', user('MANAGER')],
      ['a waiter with ORDER_LATE_CANCEL', user('WAITER', ['ORDER_LATE_CANCEL'])],
    ])('422 CANCELLATION_REASON_REQUIRED for %s cancelling late without a reason', (_who, caller) => {
      for (const from of ['PREPARING', 'READY'] as const) {
        const problem = problemOf(() => decideTransition(caller, order(from), { status: 'CANCELLED' }));
        expect(problem.toProblem()).toEqual({
          type: '/problems/cancellation-reason-required',
          title: 'Cancellation reason required',
          status: 422,
          code: 'CANCELLATION_REASON_REQUIRED',
          detail: 'A reason is required to cancel an order in PREPARING or READY.',
        });
      }
    });
  });

  it('does not read the request beyond status and reason', () => {
    const requested = { status: 'PREPARING', reason: undefined } as RequestedTransition;

    expect(decideTransition(user('CHEF'), order('PENDING'), requested)).toEqual({ kind: 'START_PREPARATION', from: 'PENDING', to: 'PREPARING' });
  });
});
