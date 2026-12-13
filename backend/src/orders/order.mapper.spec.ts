import type { UserSummary } from '../users/users.service';
import {
  groupByOrderId,
  referencedUserIds,
  summaryOf,
  toCancellation,
  toOrder,
  toOrderItem,
  toPageMeta,
  toStatusChange,
} from './order.mapper';
import type { OrderItemRow, OrderRow, StatusHistoryRow } from './order.types';

const WAITER: UserSummary = { id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01', username: 'waiter01', fullName: 'Demo Waiter' };
const CHEF: UserSummary = { id: '9b2d7c10-4e5f-4a6b-8c7d-0e1f2a3b4c5d', username: 'chef01', fullName: 'Demo Chef' };
const MANAGER: UserSummary = { id: '5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f', username: 'manager01', fullName: 'Demo Manager' };
const USERS = new Map([WAITER, CHEF, MANAGER].map((user) => [user.id, user]));

const ORDER_ID = '7d1f0c2e-5b7a-4c1e-9a3f-2f6b8f0d9a11';

/** A PENDING order row as pg returns it: numeric and bigint as strings, timestamptz as Date. */
const PENDING_ROW: OrderRow = {
  id: ORDER_ID,
  order_number: '1042',
  status: 'PENDING',
  table_label: 'T12',
  note: null,
  total_price: '630.00',
  created_by: WAITER.id,
  created_at: new Date('2026-11-05T18:30:00Z'),
  updated_at: new Date('2026-11-05T18:30:00Z'),
  preparation_started_at: null,
  ready_at: null,
  cancelled_by: null,
  cancelled_at: null,
  cancel_reason: null,
  previous_status: null,
  late_cancellation: null,
};

const ITEMS: OrderItemRow[] = [
  {
    id: '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a01',
    order_id: ORDER_ID,
    menu_item_id: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01',
    recipe_version: 3,
    menu_item_name_snapshot: 'Margherita Pizza',
    quantity: 2,
    unit_price: '240.00',
    note: 'Extra crispy',
    line_no: 1,
  },
  {
    id: '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a02',
    order_id: ORDER_ID,
    menu_item_id: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c02',
    recipe_version: 1,
    menu_item_name_snapshot: 'Garden Salad',
    quantity: 1,
    unit_price: '150.50',
    note: null,
    line_no: 2,
  },
];

function historyRow(overrides: Partial<StatusHistoryRow>): StatusHistoryRow {
  return {
    id: '1a2b3c4d-0000-4000-8000-000000000001',
    order_id: ORDER_ID,
    from_status: null,
    to_status: 'PENDING',
    changed_by: WAITER.id,
    changed_at: new Date('2026-11-05T18:30:00Z'),
    reason: null,
    ...overrides,
  };
}

describe('order mapper', () => {
  it('maps the contract example order (POST /orders 201 example) field by field', () => {
    const order = toOrder(PENDING_ROW, ITEMS, [historyRow({})], USERS);

    expect(order).toStrictEqual({
      id: ORDER_ID,
      orderNumber: 1042,
      tableLabel: 'T12',
      status: 'PENDING',
      items: [
        {
          id: '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a01',
          menuItemId: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01',
          menuItemName: 'Margherita Pizza',
          quantity: 2,
          unitPrice: 240,
          recipeVersion: 3,
          note: 'Extra crispy',
        },
        {
          id: '0e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a02',
          menuItemId: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c02',
          menuItemName: 'Garden Salad',
          quantity: 1,
          unitPrice: 150.5,
          recipeVersion: 1,
        },
      ],
      totalPrice: 630,
      createdBy: WAITER,
      createdAt: '2026-11-05T18:30:00.000Z',
      updatedAt: '2026-11-05T18:30:00.000Z',
      statusHistory: [{ toStatus: 'PENDING', changedBy: WAITER, changedAt: '2026-11-05T18:30:00.000Z' }],
    });
  });

  it('turns numeric and bigint strings into numbers', () => {
    const order = toOrder({ ...PENDING_ROW, order_number: '9007199254740991', total_price: '0.10' }, ITEMS, [], USERS);

    expect(order.orderNumber).toBe(9007199254740991);
    expect(order.totalPrice).toBe(0.1);
    expect(typeof order.items[0].unitPrice).toBe('number');
  });

  it('builds the properties in the order of the contract schemas', () => {
    const cancelled: OrderRow = {
      ...PENDING_ROW,
      status: 'CANCELLED',
      note: 'Window seat',
      preparation_started_at: new Date('2026-11-05T18:35:00Z'),
      ready_at: new Date('2026-11-05T18:45:00Z'),
      cancelled_by: MANAGER.id,
      cancelled_at: new Date('2026-11-05T18:50:00Z'),
      cancel_reason: 'Guest left',
      previous_status: 'READY',
      late_cancellation: true,
    };
    const order = toOrder(cancelled, ITEMS, [historyRow({ reason: 'x' })], USERS);

    expect(Object.keys(order)).toEqual([
      'id',
      'orderNumber',
      'tableLabel',
      'note',
      'status',
      'items',
      'totalPrice',
      'createdBy',
      'createdAt',
      'updatedAt',
      'preparationStartedAt',
      'readyAt',
      'cancellation',
      'statusHistory',
    ]);
    expect(Object.keys(order.items[0])).toEqual([
      'id',
      'menuItemId',
      'menuItemName',
      'quantity',
      'unitPrice',
      'recipeVersion',
      'note',
    ]);
    expect(Object.keys(order.cancellation ?? {})).toEqual(['previousStatus', 'late', 'reason', 'cancelledBy', 'cancelledAt']);
    expect(Object.keys(order.createdBy)).toEqual(['id', 'username', 'fullName']);
  });

  it('leaves NULL columns out instead of returning null', () => {
    const order = toOrder({ ...PENDING_ROW, table_label: null }, [ITEMS[1]], [historyRow({})], USERS);

    expect(JSON.stringify(order)).not.toContain('null');
    for (const key of ['tableLabel', 'note', 'preparationStartedAt', 'readyAt', 'cancellation']) {
      expect(order).not.toHaveProperty(key);
    }
    expect(order.items[0]).not.toHaveProperty('note');
    expect(order.statusHistory[0]).not.toHaveProperty('fromStatus');
    expect(order.statusHistory[0]).not.toHaveProperty('reason');
  });

  it('maps the preparation and ready times', () => {
    const ready: OrderRow = {
      ...PENDING_ROW,
      status: 'READY',
      preparation_started_at: new Date('2026-11-05T18:35:00.123Z'),
      ready_at: new Date('2026-11-05T18:45:00Z'),
    };

    expect(toOrder(ready, ITEMS, [], USERS)).toMatchObject({
      preparationStartedAt: '2026-11-05T18:35:00.123Z',
      readyAt: '2026-11-05T18:45:00.000Z',
    });
  });

  it('maps createdBy and changedBy to UserSummary and keeps the history order', () => {
    const history = [
      historyRow({}),
      historyRow({
        id: '1a2b3c4d-0000-4000-8000-000000000002',
        from_status: 'PENDING',
        to_status: 'PREPARING',
        changed_by: CHEF.id,
        changed_at: new Date('2026-11-05T18:35:00Z'),
      }),
      historyRow({
        id: '1a2b3c4d-0000-4000-8000-000000000003',
        from_status: 'PREPARING',
        to_status: 'CANCELLED',
        changed_by: MANAGER.id,
        changed_at: new Date('2026-11-05T18:40:00Z'),
        reason: 'Guest left',
      }),
    ];

    const order = toOrder(PENDING_ROW, ITEMS, history, USERS);

    expect(order.createdBy).toEqual(WAITER);
    expect(order.statusHistory).toEqual([
      { toStatus: 'PENDING', changedBy: WAITER, changedAt: '2026-11-05T18:30:00.000Z' },
      { fromStatus: 'PENDING', toStatus: 'PREPARING', changedBy: CHEF, changedAt: '2026-11-05T18:35:00.000Z' },
      {
        fromStatus: 'PREPARING',
        toStatus: 'CANCELLED',
        changedBy: MANAGER,
        changedAt: '2026-11-05T18:40:00.000Z',
        reason: 'Guest left',
      },
    ]);
    expect(Object.keys(order.statusHistory[2])).toEqual(['fromStatus', 'toStatus', 'changedBy', 'changedAt', 'reason']);
  });

  it('maps a cancellation only when its columns are filled', () => {
    const cancelled: OrderRow = {
      ...PENDING_ROW,
      status: 'CANCELLED',
      cancelled_by: WAITER.id,
      cancelled_at: new Date('2026-11-05T18:32:00Z'),
      previous_status: 'PENDING',
      late_cancellation: false,
    };

    expect(toCancellation(cancelled, USERS)).toStrictEqual({
      previousStatus: 'PENDING',
      late: false,
      cancelledBy: WAITER,
      cancelledAt: '2026-11-05T18:32:00.000Z',
    });
    expect(toCancellation(PENDING_ROW, USERS)).toBeUndefined();
    expect(toCancellation({ ...cancelled, late_cancellation: null }, USERS)).toBeUndefined();
  });

  it('maps a single item and a single status change', () => {
    expect(toOrderItem(ITEMS[1])).toEqual({
      id: ITEMS[1].id,
      menuItemId: ITEMS[1].menu_item_id,
      menuItemName: 'Garden Salad',
      quantity: 1,
      unitPrice: 150.5,
      recipeVersion: 1,
    });
    expect(toStatusChange(historyRow({ changed_at: '2026-11-05T18:30:00Z' as unknown as Date }), USERS)).toEqual({
      toStatus: 'PENDING',
      changedBy: WAITER,
      changedAt: '2026-11-05T18:30:00.000Z',
    });
  });

  it('fails loudly when a referenced user was not loaded', () => {
    expect(() => toOrder(PENDING_ROW, ITEMS, [], new Map())).toThrow(`No user summary was loaded for user ${WAITER.id}.`);
    expect(() => summaryOf(USERS, '00000000-0000-4000-8000-000000000000')).toThrow();
  });

  it('collects every user ID the orders refer to, once', () => {
    const cancelled: OrderRow = { ...PENDING_ROW, id: 'other', cancelled_by: MANAGER.id };
    const history = [historyRow({}), historyRow({ changed_by: CHEF.id }), historyRow({ changed_by: WAITER.id })];

    expect(referencedUserIds([PENDING_ROW, cancelled], history).sort()).toEqual([WAITER.id, CHEF.id, MANAGER.id].sort());
    expect(referencedUserIds([], [])).toEqual([]);
  });

  it('groups rows by order ID and keeps their order', () => {
    const rows = [
      { order_id: 'a', n: 1 },
      { order_id: 'b', n: 2 },
      { order_id: 'a', n: 3 },
    ];

    expect([...groupByOrderId(rows).entries()]).toEqual([
      ['a', [rows[0], rows[2]]],
      ['b', [rows[1]]],
    ]);
  });

  it.each([
    [1, 20, 0, 0],
    [1, 20, 20, 1],
    [2, 20, 21, 2],
    [3, 2, 5, 3],
    [9, 100, 5, 1],
  ])('page %d of size %d with %d items has %d pages', (number, size, totalItems, totalPages) => {
    expect(toPageMeta(number, size, totalItems)).toStrictEqual({ number, size, totalItems, totalPages });
  });
});
