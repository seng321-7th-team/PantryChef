import type { Kysely } from 'kysely';
import type { Database } from '../database/database.types';
import type { createApiClient } from './final-demo-seed';
import {
  performanceOrderDefinitions,
  preparePerformanceOrders,
  verifyPerformanceDataset,
} from './final-performance-fixtures';

type FixtureApi = Awaited<ReturnType<typeof createApiClient>>;

function createFixture() {
  const menuIds = Array.from(
    { length: 19 },
    (_, i) => `menu-${i + 1}`,
  );

  const definitions = performanceOrderDefinitions(menuIds);

  const orders: {
    id: string;
    note: string;
    created_by: string;
    total_price: string;
    status: string;
  }[] = [];

  const items: {
    order_id: string;
    menu_item_id: string;
    quantity: number;
    recipe_version: number;
    unit_price: string;
  }[] = [];

  const state = {
    databaseName: 'pantrychef_s4_performance',
    waiter: {
      id: 'waiter-1',
      username: 'demo_waiter',
      role: 'WAITER',
      active: true,
    },
  };

  const db = {
    getExecutor: () => ({
      transformQuery: (node: unknown) => node,
      compileQuery: () => ({}),
      executeQuery: () => Promise.resolve({
        rows: [{ database_name: state.databaseName }],
      }),
    }),
    selectFrom: (table: string) => {
      let column = '';
      let operator = '';
      let value: unknown;

      function rows() {
        const data: Record<string, object[]> = {
          users: [state.waiter],
          orders,
          order_items: items,
        };

        return (data[table] ?? []).filter((row) => {
          if (!column || operator === 'like') return true;

          return (row as Record<string, unknown>)[column] === value;
        });
      }

      const query = {
        select: () => query,
        selectAll: () => query,
        where: (c: string, op: string, v: unknown) => {
          column = c;
          operator = op;
          value = v;
          return query;
        },
        execute: () => Promise.resolve(rows()),
        executeTakeFirstOrThrow: () => {
          const row = rows()[0];
          if (!row) return Promise.reject(new Error('Missing fixture row'));
          return Promise.resolve(row);
        },
      };

      return query;
    },
  } as unknown as Kysely<Database>;

  const post = jest.fn((
    path: string,
    body: {
      note: string;
      items: { menuItemId: string; quantity: number }[];
    },
    key: string,
  ) => {
    if (path !== '/orders' || !key) {
      throw new Error('Invalid order request');
    }

    const id = `order-${orders.length + 1}`;

    const order = {
      id,
      note: body.note,
      created_by: state.waiter.id,
      total_price: '80.00',
      status: 'PENDING',
    };

    orders.push(order);

    items.push({
      order_id: id,
      menu_item_id: body.items[0].menuItemId,
      quantity: body.items[0].quantity,
      recipe_version: 1,
      unit_price: '80.00',
    });

    return Promise.resolve(order);
  });

  const patch = jest.fn((
    path: string,
    body: { status: string },
  ) => {
    const id = path.split('/')[2];
    const order = orders.find((row) => row.id === id);

    if (!order) throw new Error('Missing order');

    order.status = body.status;
    return Promise.resolve(order);
  });

  const waiter = { post } as unknown as FixtureApi;
  const chef = { patch } as unknown as FixtureApi;

  return {
    db, waiter, chef, menuIds, definitions,
    orders, items, state, post, patch,
  };
}

describe('S4-11 performance order preparation', () => {
  it('creates 500 unique orders and completes their lifecycle', async () => {
    const f = createFixture();

    const ids = await preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    );

    expect(ids).toHaveLength(500);
    expect(new Set(ids).size).toBe(500);
    expect(f.orders).toHaveLength(500);
    expect(f.items).toHaveLength(500);
    expect(f.post).toHaveBeenCalledTimes(500);
    expect(f.patch).toHaveBeenCalledTimes(1000);

    expect(f.orders.every(
      (order) => order.status === 'READY',
    )).toBe(true);

    expect(f.post).toHaveBeenNthCalledWith(
      1,
      '/orders',
      {
        note: 'S4-PERFORMANCE-REFERENCE-001',
        items: [{ menuItemId: 'menu-1', quantity: 1 }],
      },
      's4-performance-reference-001',
    );

    expect(f.patch).toHaveBeenNthCalledWith(
      1, '/orders/order-1/status', { status: 'PREPARING' },
    );

    expect(f.patch).toHaveBeenNthCalledWith(
      2, '/orders/order-1/status', { status: 'READY' },
    );
  });

  it('reuses completed orders without additional writes', async () => {
    const f = createFixture();

    const first = await preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    );

    f.post.mockClear();
    f.patch.mockClear();

    const second = await preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    );

    expect(second).toEqual(first);
    expect(f.post).not.toHaveBeenCalled();
    expect(f.patch).not.toHaveBeenCalled();
  });

  it('rejects an unexpected database before writing', async () => {
    const f = createFixture();
    f.state.databaseName = 'unrelated_database';

    await expect(preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    )).rejects.toThrow('Unexpected performance fixture database');

    expect(f.post).not.toHaveBeenCalled();
    expect(f.patch).not.toHaveBeenCalled();
  });

  it.each([
    { role: 'MANAGER', active: true },
    { role: 'WAITER', active: false },
  ])('rejects an invalid waiter account: %j', async (user) => {
    const f = createFixture();
    Object.assign(f.state.waiter, user);

    await expect(preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    )).rejects.toThrow('Invalid performance waiter account');

    expect(f.post).not.toHaveBeenCalled();
  });

  it('rejects duplicate reference orders', async () => {
    const f = createFixture();

    await preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    );

    f.orders.push({ ...f.orders[0], id: 'duplicate' });

    await expect(preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    )).rejects.toThrow('Duplicate fixture');
  });

  it('rejects cancelled reference orders', async () => {
    const f = createFixture();

    await preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    );

    f.orders[0].status = 'CANCELLED';

    await expect(preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    )).rejects.toThrow('Order fixture conflict');
  });

  it('rejects inconsistent order quantities', async () => {
    const f = createFixture();

    await preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    );

    f.items[0].quantity = 2;

    await expect(preparePerformanceOrders(
      f.db, f.waiter, f.chef, f.menuIds,
    )).rejects.toThrow('Order fixture conflict');
  });
});

function createDataset() {
  const ids = Array.from(
    { length: 500 },
    (_, i) => `order-${i + 1}`,
  );

  const orders = ids.map((id) => ({
    id,
    status: 'READY',
  }));

  const reservations = ids.map((id) => ({
    order_id: id,
    status: 'CONSUMED',
    quantity: 100,
  }));

  const stock = {
    on_hand: 50000,
    reserved: 0,
    available: 50000,
  };

  const movements = [
    {
      type: 'ADJUSTMENT',
      reason: 'INITIAL_STOCK',
      quantity: 100000,
      order_id: null as string | null,
    },
    ...ids.flatMap((id) => [
      {
        type: 'RESERVE',
        reason: '',
        quantity: 100,
        order_id: id,
      },
      {
        type: 'CONSUME',
        reason: '',
        quantity: -100,
        order_id: id,
      },
    ]),
  ];

  const db = {
    selectFrom: (table: string) => {
      const data: Record<string, object[]> = {
        orders,
        reservations,
        inventory: [stock],
        stock_movements: movements,
      };

      const query = {
        select: () => query,
        selectAll: () => query,
        where: () => query,
        execute: () => Promise.resolve(data[table]),
        executeTakeFirstOrThrow: () => Promise.resolve(data[table][0]),
      };

      return query;
    },
  } as unknown as Kysely<Database>;

  return { db, ids, orders, reservations, stock, movements };
}

describe('S4-11 performance dataset verification', () => {
  it('accepts a complete and consistent reference dataset', async () => {
    const f = createDataset();

    await expect(
      verifyPerformanceDataset(f.db, 'ingredient-1', f.ids),
    ).resolves.toBeUndefined();
  });

  it('rejects missing reference IDs', async () => {
    const f = createDataset();

    await expect(
      verifyPerformanceDataset(f.db, 'ingredient-1', []),
    ).rejects.toThrow('Performance reference order count mismatch');
  });

  it('rejects duplicate reference IDs', async () => {
    const f = createDataset();
    f.ids[1] = f.ids[0];

    await expect(
      verifyPerformanceDataset(f.db, 'ingredient-1', f.ids),
    ).rejects.toThrow('Performance reference order count mismatch');
  });

  it('rejects orders that are not READY', async () => {
    const f = createDataset();
    f.orders[0].status = 'PENDING';

    await expect(
      verifyPerformanceDataset(f.db, 'ingredient-1', f.ids),
    ).rejects.toThrow('Performance reference order verification failed');
  });

  it('rejects reservations that are not consumed', async () => {
    const f = createDataset();
    f.reservations[0].status = 'RESERVED';

    await expect(
      verifyPerformanceDataset(f.db, 'ingredient-1', f.ids),
    ).rejects.toThrow('Performance reservation verification failed');
  });

  it('rejects incorrect remaining stock', async () => {
    const f = createDataset();
    f.stock.on_hand = 49999;

    await expect(
      verifyPerformanceDataset(f.db, 'ingredient-1', f.ids),
    ).rejects.toThrow('Performance final stock verification failed');
  });

  it('rejects missing stock movements', async () => {
    const f = createDataset();
    f.movements.pop();

    await expect(
      verifyPerformanceDataset(f.db, 'ingredient-1', f.ids),
    ).rejects.toThrow('Performance stock movement verification failed');
  });

  it('rejects incorrect order movement quantities', async () => {
    const f = createDataset();
    f.movements[1].quantity = 99;

    await expect(
      verifyPerformanceDataset(f.db, 'ingredient-1', f.ids),
    ).rejects.toThrow('Performance order movement conflict');
  });
});
