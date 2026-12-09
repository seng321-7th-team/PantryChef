import { describe, expect, it } from 'vitest';
import { ApiProblemError, isUncertainOutcome, NetworkError, UnexpectedResponseError } from '../errors';
import type { OrderCreate } from '../types';
import { createMockOrdersService } from './mockOrdersService';
import { figmaSampleOrders } from './sampleOrders';
import { sampleMenuItems } from './sampleScreens';

const menu = sampleMenuItems();
const menemen = menu.find((item) => item.name === 'Menemen')!;
const salad = menu.find((item) => item.name === 'Shepherd Salad')!;
const body: OrderCreate = {
  tableLabel: '4',
  items: [
    { menuItemId: menemen.id, quantity: 2 },
    { menuItemId: salad.id, quantity: 1 },
  ],
};

function service() {
  return createMockOrdersService({ orders: figmaSampleOrders(), menuItems: menu });
}

async function failure(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the request to fail');
    },
    (error: unknown) => error,
  );
}

describe('mock POST /orders', () => {
  it('creates a PENDING order after the highest sample number and lists it', async () => {
    const mock = service();
    const order = await mock.createOrder(body, 'key-1');

    expect(order).toMatchObject({ orderNumber: 1044, tableLabel: '4', status: 'PENDING', totalPrice: 2 * 150 + 110 });
    expect(order.items.map((line) => [line.menuItemName, line.quantity])).toEqual([
      ['Menemen', 2],
      ['Shepherd Salad', 1],
    ]);
    const pending = await mock.listOrders({ status: 'PENDING', sort: '-createdAt', page: 1, size: 100 });
    expect(pending.items.map((o) => o.orderNumber)).toContain(1044);
  });

  it('answers a repeat with the same key and body with the same order and creates nothing new', async () => {
    const mock = service();
    const first = await mock.createOrder(body, 'key-1');
    const again = await mock.createOrder(structuredClone(body), 'key-1');

    expect(again).toEqual(first);
    expect(mock.snapshot().filter((o) => o.id === first.id)).toHaveLength(1);
    expect(mock.snapshot()).toHaveLength(figmaSampleOrders().length + 1);
  });

  it('rejects the same key with a different body', async () => {
    const mock = service();
    await mock.createOrder(body, 'key-1');
    const error = await failure(mock.createOrder({ ...body, tableLabel: '5' }, 'key-1'));
    expect((error as ApiProblemError).code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it.each(['network-after-apply', 'unreadable-after-apply'] as const)(
    'creates the order once when the answer is lost (%s) and the retry reuses the key',
    async (fault) => {
      const mock = service();
      mock.failNextCreate(fault);
      const error = await failure(mock.createOrder(body, 'key-1'));
      expect(error).toBeInstanceOf(fault === 'network-after-apply' ? NetworkError : UnexpectedResponseError);
      expect(isUncertainOutcome(error)).toBe(true);

      const order = await mock.createOrder(body, 'key-1');
      expect(order.orderNumber).toBe(1044);
      expect(mock.snapshot()).toHaveLength(figmaSampleOrders().length + 1);
    },
  );

  it.each(['network', 'server-error', 'service-unavailable'] as const)(
    'creates nothing on %s, so the retry creates the order',
    async (fault) => {
      const mock = service();
      mock.failNextCreate(fault);
      expect(isUncertainOutcome(await failure(mock.createOrder(body, 'key-1')))).toBe(true);
      expect(mock.snapshot()).toHaveLength(figmaSampleOrders().length);

      await mock.createOrder(body, 'key-1');
      expect(mock.snapshot()).toHaveLength(figmaSampleOrders().length + 1);
    },
  );

  it('keeps nothing for a key after INSUFFICIENT_STOCK, so the key is processed again', async () => {
    const mock = service();
    mock.failNextCreate('insufficient-stock');
    const error = (await failure(mock.createOrder(body, 'key-1'))) as ApiProblemError;
    expect(error.status).toBe(409);
    expect(error.problem?.shortages?.[0]).toMatchObject({ ingredientName: 'Minced beef', required: 600, available: 500 });
    expect(mock.snapshot()).toHaveLength(figmaSampleOrders().length);

    await expect(mock.createOrder(body, 'key-1')).resolves.toMatchObject({ orderNumber: 1044 });
  });

  it('checks the OrderCreate limits, counting characters as code points', async () => {
    const mock = service();
    const tooLong = (await failure(mock.createOrder({ ...body, tableLabel: 'x'.repeat(21) }, 'key-1'))) as ApiProblemError;
    expect(tooLong.status).toBe(422);
    expect(tooLong.problem?.errors).toEqual([{ field: 'tableLabel', message: 'must be at most 20 characters' }]);

    await expect(mock.createOrder({ ...body, tableLabel: '🍕'.repeat(20) }, 'key-2')).resolves.toMatchObject({
      tableLabel: '🍕'.repeat(20),
    });
    const noItems = (await failure(mock.createOrder({ items: [] }, 'key-3'))) as ApiProblemError;
    expect(noItems.problem?.errors?.[0]?.field).toBe('items');
    const zero = (await failure(mock.createOrder({ items: [{ menuItemId: menemen.id, quantity: 0 }] }, 'key-4'))) as ApiProblemError;
    expect(zero.problem?.errors?.[0]?.field).toBe('items[0].quantity');
  });

  it('rejects a menu item it does not know with MENU_ITEM_UNAVAILABLE', async () => {
    const mock = service();
    const error = (await failure(
      mock.createOrder({ items: [{ menuItemId: '00000000-0000-4000-8000-000000000399', quantity: 1 }] }, 'key-1'),
    )) as ApiProblemError;
    expect(error.status).toBe(422);
    expect(error.code).toBe('MENU_ITEM_UNAVAILABLE');
  });

  it('records each request with its key and a copy of its body', async () => {
    const mock = service();
    const sent = structuredClone(body);
    await mock.createOrder(sent, 'key-1');
    sent.items[0]!.quantity = 9;
    expect(mock.calls.create).toEqual([{ body, idempotencyKey: 'key-1' }]);
  });
});
