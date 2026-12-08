import { describe, expect, it } from 'vitest';
import { orderShapeProblem } from './orderShape';

const waiter = { id: 'u-1', username: 'waiter01', fullName: 'Demo Waiter' };

function validOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: '7d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
    orderNumber: 1044,
    status: 'PENDING',
    items: [{ id: 'oi-1', menuItemId: 'm-1', menuItemName: 'Menemen', quantity: 2, unitPrice: 120, recipeVersion: 1 }],
    totalPrice: 240,
    createdBy: waiter,
    createdAt: '2026-12-03T12:00:00Z',
    updatedAt: '2026-12-03T12:00:00Z',
    statusHistory: [{ toStatus: 'PENDING', changedBy: waiter, changedAt: '2026-12-03T12:00:00Z' }],
    ...overrides,
  };
}

describe('orderShapeProblem', () => {
  it('accepts an order with the required fields of the contract', () => {
    expect(orderShapeProblem(validOrder())).toBeNull();
  });

  it('accepts a replayed order that has moved on, with optional fields, and a price of 0', () => {
    const replayed = validOrder({
      status: 'PREPARING',
      tableLabel: 'T12',
      totalPrice: 0,
      preparationStartedAt: '2026-12-03T12:05:00Z',
      statusHistory: [
        { toStatus: 'PENDING', changedBy: waiter, changedAt: '2026-12-03T12:00:00Z' },
        { fromStatus: 'PENDING', toStatus: 'PREPARING', changedBy: { id: 'u-2', username: 'chef01', fullName: 'Demo Chef' }, changedAt: '2026-12-03T12:05:00Z' },
      ],
    });
    expect(orderShapeProblem(replayed)).toBeNull();
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['an empty object', {}],
    ['a missing statusHistory', validOrder({ statusHistory: undefined })],
    ['an empty statusHistory', validOrder({ statusHistory: [] })],
    ['an empty items list', validOrder({ items: [] })],
    ['an orderNumber of 0', validOrder({ orderNumber: 0 })],
    ['an unknown status', validOrder({ status: 'DONE' })],
    ['a totalPrice sent as a string', validOrder({ totalPrice: '240' })],
    ['a createdBy without fullName', validOrder({ createdBy: { id: 'u-1', username: 'waiter01' } })],
    ['an item with quantity 0', validOrder({ items: [{ id: 'oi-1', menuItemId: 'm-1', menuItemName: 'Menemen', quantity: 0, unitPrice: 120, recipeVersion: 1 }] })],
    ['a status change without changedAt', validOrder({ statusHistory: [{ toStatus: 'PENDING', changedBy: waiter }] })],
  ])('reports a problem for %s', (_case, value) => {
    expect(orderShapeProblem(value)).toEqual(expect.any(String));
  });
});
