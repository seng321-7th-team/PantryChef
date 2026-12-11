import { describe, expect, it } from 'vitest';
import { safeReturnPath } from './returnPath';

describe('safeReturnPath', () => {
  it.each([
    ['#/manager/inventory', '/manager/inventory'],
    ['/chef/kitchen', '/chef/kitchen'],
    ['#/waiter/orders/', '/waiter/orders'],
    ['#/manager/recipes/new', '/manager/recipes/new'],
  ])('accepts the app screen %j', (value, expected) => {
    expect(safeReturnPath(value)).toBe(expected);
  });

  it.each([
    'https://evil.example/manager/inventory',
    '//evil.example/manager/inventory',
    '#//evil.example/manager/inventory',
    '/\\evil.example',
    'javascript:alert(1)',
    'manager/inventory',
    '/',
    '#/',
    '',
    '/manager/unknown',
    '/manager/inventory?next=//evil.example',
  ])('rejects %j', (value) => {
    expect(safeReturnPath(value)).toBeNull();
  });

  it('rejects a missing value', () => {
    expect(safeReturnPath(null)).toBeNull();
    expect(safeReturnPath(undefined)).toBeNull();
  });
});
