import type { Permission, Role } from '../database/database.types';
import { canLateCancel, hasPermission, isPermission, isRole, type AuthenticatedUser } from './authenticated-user';

function user(role: Role, permissions: Permission[] = []): AuthenticatedUser {
  return { id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01', role, permissions };
}

describe('canLateCancel (ADR-006, D-12)', () => {
  it.each([
    ['MANAGER without permissions', user('MANAGER'), true],
    ['MANAGER with ORDER_LATE_CANCEL', user('MANAGER', ['ORDER_LATE_CANCEL']), true],
    ['WAITER with ORDER_LATE_CANCEL', user('WAITER', ['ORDER_LATE_CANCEL']), true],
    ['WAITER without ORDER_LATE_CANCEL', user('WAITER'), false],
    ['CHEF with ORDER_LATE_CANCEL', user('CHEF', ['ORDER_LATE_CANCEL']), false],
    ['CHEF without permissions', user('CHEF'), false],
  ])('%s → %p', (_name, caller, expected) => {
    expect(canLateCancel(caller)).toBe(expected);
  });
});

describe('hasPermission', () => {
  it('is true only when the token listed the permission', () => {
    expect(hasPermission(user('WAITER', ['ORDER_LATE_CANCEL']), 'ORDER_LATE_CANCEL')).toBe(true);
    expect(hasPermission(user('MANAGER'), 'ORDER_LATE_CANCEL')).toBe(false);
  });
});

describe('isRole and isPermission', () => {
  it.each(['WAITER', 'CHEF', 'MANAGER'])('accepts the role %s', (role) => {
    expect(isRole(role)).toBe(true);
  });

  it.each(['ADMIN', 'waiter', '', undefined, 1])('rejects the role %p', (role) => {
    expect(isRole(role)).toBe(false);
  });

  it('accepts only ORDER_LATE_CANCEL as a permission', () => {
    expect(isPermission('ORDER_LATE_CANCEL')).toBe(true);
    expect(isPermission('ORDER_DELETE')).toBe(false);
    expect(isPermission(null)).toBe(false);
  });
});
