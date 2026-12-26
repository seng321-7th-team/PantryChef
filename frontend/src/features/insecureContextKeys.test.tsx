import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockIngredientsService } from '../api/mock/mockIngredientsService';
import { createMockOrdersService } from '../api/mock/mockOrdersService';
import { figmaSampleOrders } from '../api/mock/sampleOrders';
import { sampleIngredients, sampleMenuItems } from '../api/mock/sampleScreens';
import type { OrdersService } from '../api/ordersService';
import type { Order, OrderCreate, UserSummary } from '../api/types';
import { KitchenBoardPage } from './kitchen/KitchenBoardPage';
import { createOrderSubmissionStore } from './waiter/orderSubmissionStore';
import { MyOpenOrdersPanel } from './waiter/MyOpenOrdersPanel';

// A device on the same network opens http://<IP of the PC>: no secure context, so no
// crypto.randomUUID(). The screens must still create their own Idempotency-Key and send the request (#259).

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Removes crypto.randomUUID for the test; `getRandomValues` still works, as in a browser without a secure context. */
function insecureContext() {
  const real = globalThis.crypto;
  const getRandomValues = vi.fn((bytes: Uint8Array<ArrayBuffer>) => real.getRandomValues(bytes));
  vi.stubGlobal('crypto', { getRandomValues });
  expect(globalThis.crypto.randomUUID).toBeUndefined();
  return getRandomValues;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('without crypto.randomUUID (no secure context)', () => {
  describe('Waiter order submission', () => {
    const body: OrderCreate = { tableLabel: 'T12', items: [{ menuItemId: 'm-1', quantity: 2 }] };
    const created = { id: 'o-1', orderNumber: 1044 } as Order;

    function service(keys: string[]): Pick<OrdersService, 'createOrder'> {
      return {
        createOrder: async (_body, key) => {
          keys.push(key);
          return created;
        },
      };
    }

    it('creates its own UUID v4 key and sends the request', async () => {
      insecureContext();
      const keys: string[] = [];
      const store = createOrderSubmissionStore(service(keys), { unloadTarget: null });

      store.send(body);
      await settle();

      expect(keys).toHaveLength(1);
      expect(keys[0]).toMatch(UUID_V4);
      expect(store.getSnapshot().state).toMatchObject({ phase: 'editing', result: { kind: 'sent', order: created } });
    });

    it('still uses the key function it is given, and never asks for random bytes', async () => {
      const getRandomValues = insecureContext();
      const keys: string[] = [];
      const store = createOrderSubmissionStore(service(keys), { createIdempotencyKey: () => 'key-1', unloadTarget: null });

      store.send(body);
      await settle();

      expect(keys).toEqual(['key-1']);
      expect(getRandomValues).not.toHaveBeenCalled();
    });
  });

  it('Kitchen board: a status change carries a UUID v4 key', async () => {
    insecureContext();
    const base = createMockOrdersService({ orders: figmaSampleOrders() });
    const user = userEvent.setup();
    render(<KitchenBoardPage service={base} options={{ pollIntervalMs: 60_000 }} />);
    await screen.findByRole('region', { name: 'Pending' });

    await user.click(screen.getByRole('button', { name: 'Start preparing order #1042' }));

    await waitFor(() => expect(base.calls.update).toHaveLength(1));
    expect(base.calls.update[0]!.idempotencyKey).toMatch(UUID_V4);
  });

  it('Cancel from "My open orders": the cancel request carries a UUID v4 key', async () => {
    insecureContext();
    const waiter: UserSummary = { id: '00000000-0000-4000-8000-00000000a11c', username: 'alice', fullName: 'Alice Waiter' };
    const template = figmaSampleOrders(new Date('2026-12-05T00:00:00Z'))[0]!;
    const pending: Order = {
      ...template,
      id: '00000000-0000-4000-8000-000000000042',
      orderNumber: 42,
      tableLabel: '4',
      status: 'PENDING',
      createdBy: waiter,
      createdAt: '2026-12-05T08:42:00Z',
      updatedAt: '2026-12-05T08:00:00Z',
    };
    const keys: string[] = [];
    const cancelService: Pick<OrdersService, 'updateOrderStatus'> = {
      updateOrderStatus: async (_orderId, _update, key) => {
        keys.push(key);
        return { ...pending, status: 'CANCELLED' };
      },
    };
    const user = userEvent.setup();
    render(
      <MyOpenOrdersPanel
        service={createMockOrdersService({ orders: [pending] })}
        userId={waiter.id}
        options={{ now: () => new Date('2026-12-05T09:00:00Z'), pollIntervalMs: 3_600_000 }}
        cancel={{ service: cancelService, canLateCancel: false }}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'Cancel order #42' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel order' }));

    await waitFor(() => expect(keys).toHaveLength(1));
    expect(keys[0]).toMatch(UUID_V4);
  });

  describe('sample-data services', () => {
    it('create an order id', async () => {
      insecureContext();
      const menu = sampleMenuItems();
      const service = createMockOrdersService({ orders: [], menuItems: menu });

      const order = await service.createOrder({ tableLabel: 'T1', items: [{ menuItemId: menu[0]!.id, quantity: 1 }] }, 'key-1');

      expect(order.id).toMatch(UUID_V4);
    });

    it('create an ingredient id', async () => {
      insecureContext();
      const service = createMockIngredientsService({ ingredients: sampleIngredients() });

      const created = await service.createIngredient({ name: 'Bulgur', unit: 'g', lowStockThreshold: 2000 });

      expect(created.id).toMatch(UUID_V4);
    });
  });
});
