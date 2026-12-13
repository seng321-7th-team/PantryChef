import { describe, expect, it, vi } from 'vitest';
import { createHttpOrdersService } from '../../api/httpOrdersService';
import type { OrderCreate } from '../../api/types';
import { createOrderSubmissionStore } from './orderSubmissionStore';

// The submission store with the real HTTP adapter and scripted fetch answers: a 2xx answer whose
// body isn't an Order must not confirm the order. Scripted fetch only; no API was called.

const body: OrderCreate = { tableLabel: 'T12', items: [{ menuItemId: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01', quantity: 2 }] };
const waiter = { id: 'u-1', username: 'waiter01', fullName: 'Demo Waiter' };
const order = {
  id: 'o-9',
  orderNumber: 1043,
  status: 'PENDING',
  items: [{ id: 'oi-1', menuItemId: body.items[0]!.menuItemId, menuItemName: 'Menemen', quantity: 2, unitPrice: 120, recipeVersion: 1 }],
  totalPrice: 240,
  createdBy: waiter,
  createdAt: '2026-12-03T12:00:00Z',
  updatedAt: '2026-12-03T12:00:00Z',
  statusHistory: [{ toStatus: 'PENDING', changedBy: waiter, changedAt: '2026-12-03T12:00:00Z' }],
};

function json(value: unknown, status = 201) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(answers: Response[]) {
  const fetchImpl = vi.fn<typeof fetch>(async () => answers.shift() ?? json({}, 500));
  const service = createHttpOrdersService({ baseUrl: '/v1', getAccessToken: () => 'token', fetchImpl });
  let n = 0;
  const store = createOrderSubmissionStore(service, { createIdempotencyKey: () => `key-${++n}`, unloadTarget: null });
  const sent = () => fetchImpl.mock.calls.map(([, init]) => ({ body: init!.body, key: new Headers(init!.headers).get('Idempotency-Key') }));
  return { store, sent };
}

describe('a 201 answer to POST /orders that is not an Order', () => {
  it.each([
    ['an empty object', {}],
    ['null', null],
    ['an order without statusHistory', { ...order, statusHistory: undefined }],
  ])('(%s) leaves the order unclear with its body and key, and Retry sends exactly them', async (_case, malformed) => {
    const { store, sent } = setup([json(malformed), json(order)]);

    store.send(body);
    await settle();

    const unclear = store.getSnapshot().state;
    expect(unclear.phase).toBe('uncertain');
    if (unclear.phase !== 'uncertain') return;
    expect(unclear.view.title).toBe("We couldn't confirm the order.");
    expect(unclear.attempt).toEqual({ key: 'key-1', body });

    store.retry();
    await settle();

    expect(sent()).toHaveLength(2);
    expect(sent()[1]).toEqual(sent()[0]);
    expect(sent()[1]).toEqual({ body: JSON.stringify(body), key: 'key-1' });
    const settled = store.getSnapshot().state;
    expect(settled).toMatchObject({ phase: 'editing', result: { kind: 'sent', order: { orderNumber: 1043 } } });
  });

  it('a valid 201 answer confirms the order at once', async () => {
    const { store, sent } = setup([json(order)]);

    store.send(body);
    await settle();

    expect(store.getSnapshot().state).toMatchObject({ phase: 'editing', result: { kind: 'sent', order: { orderNumber: 1043 } } });
    expect(sent()).toHaveLength(1);
  });
});
