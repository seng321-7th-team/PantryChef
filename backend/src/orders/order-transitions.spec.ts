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

describe('decideTransition (S3-17)', () => {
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

  it('does not read the request beyond status and reason', () => {
    const requested = { status: 'PREPARING', reason: undefined } as RequestedTransition;

    expect(decideTransition(user('CHEF'), order('PENDING'), requested)).toEqual({ kind: 'START_PREPARATION', from: 'PENDING', to: 'PREPARING' });
  });
});
