import { describe, expect, it } from 'vitest';
import { canLateCancel } from './canLateCancel';

describe('canLateCancel', () => {
  it.each([
    ['a manager without extra permissions', { role: 'MANAGER', permissions: [] }, true],
    ['a manager with ORDER_LATE_CANCEL', { role: 'MANAGER', permissions: ['ORDER_LATE_CANCEL'] }, true],
    ['a waiter with ORDER_LATE_CANCEL', { role: 'WAITER', permissions: ['ORDER_LATE_CANCEL'] }, true],
    ['a waiter without it', { role: 'WAITER', permissions: [] }, false],
    ['a chef without it', { role: 'CHEF', permissions: [] }, false],
    ['a chef with it (the permission does nothing for chefs)', { role: 'CHEF', permissions: ['ORDER_LATE_CANCEL'] }, false],
  ] as const)('%s: %s', (_label, user, expected) => {
    expect(canLateCancel(user)).toBe(expected);
  });
});
