import { describe, expect, it } from 'vitest';
import { figmaSampleOrders } from '../../api/mock/sampleOrders';
import { listOrdersSearchParams } from '../../api/listOrdersQuery';
import { restaurantDayStart } from '../../api/restaurantDay';
import { BOARD_STATUSES, type BoardData, columnQuery, moveOrder } from './kitchenModel';

/** One minute after the latest sample order (12:44 local), on the same restaurant day. */
const SAMPLE_DAY = new Date('2026-11-18T12:45:00');

function board(): BoardData {
  const orders = figmaSampleOrders(new Date('2026-11-18T00:00:00'));
  return Object.fromEntries(
    BOARD_STATUSES.map((status) => {
      const list = orders.filter((o) => o.status === status);
      return [status, { orders: list, totalItems: list.length }];
    }),
  ) as BoardData;
}

describe('kitchenModel', () => {
  const NOON_ISTANBUL = new Date('2026-12-04T09:00:00Z');

  it('asks for active orders from every date, oldest first, and Ready only from today in Istanbul (#181)', () => {
    expect(columnQuery('PENDING', 1, NOON_ISTANBUL)).toEqual({ status: 'PENDING', sort: 'createdAt', page: 1, size: 100 });
    expect(columnQuery('PREPARING', 2, NOON_ISTANBUL)).toEqual({ status: 'PREPARING', sort: 'createdAt', page: 2, size: 100 });
    expect(columnQuery('READY', 1, NOON_ISTANBUL)).toEqual({
      status: 'READY',
      sort: '-createdAt',
      page: 1,
      size: 100,
      from: '2026-12-04T00:00:00+03:00',
    });
  });

  it('sends the Ready query through the shared serializer, with the + of the offset as %2B', () => {
    const query = listOrdersSearchParams(columnQuery('READY', 1, NOON_ISTANBUL)).toString();
    expect(query).toBe('status=READY&sort=-createdAt&page=1&size=100&from=2026-12-04T00%3A00%3A00%2B03%3A00');
  });

  it.each([
    ['the last second of 3 December in Istanbul', '2026-12-03T20:59:59Z', '2026-12-03T00:00:00+03:00'],
    ['midnight starting 4 December in Istanbul', '2026-12-03T21:00:00Z', '2026-12-04T00:00:00+03:00'],
    ['a UTC date that is still 3 December', '2026-12-03T23:30:00Z', '2026-12-04T00:00:00+03:00'],
    ['the last second of 4 December in Istanbul', '2026-12-04T20:59:59Z', '2026-12-04T00:00:00+03:00'],
  ])('starts the restaurant day correctly at %s', (_case, now, expected) => {
    expect(restaurantDayStart(new Date(now))).toBe(expected);
  });

  it('moves an order between columns and keeps the totals consistent', () => {
    const start = board();
    const order = start.PENDING.orders.find((o) => o.orderNumber === 1042)!;
    const next = moveOrder(start, { ...order, status: 'PREPARING' }, 'PENDING', SAMPLE_DAY);

    expect(next.PENDING.totalItems).toBe(2);
    expect(next.PREPARING.totalItems).toBe(2);
    expect(next.READY.totalItems).toBe(1);
    expect(next.PREPARING.orders.map((o) => o.orderNumber)).toEqual([1041, 1042]);
  });

  it('does not count a change twice when a refresh already shows the order in its new column', () => {
    const start = board();
    const order = start.PENDING.orders.find((o) => o.orderNumber === 1042)!;
    const preparing = { ...order, status: 'PREPARING' as const };
    // Board after a refresh that already reflects the change: 2 / 2 / 1, #1042 in Preparing.
    const refreshed = moveOrder(start, preparing, 'PENDING', SAMPLE_DAY);
    expect([refreshed.PENDING.totalItems, refreshed.PREPARING.totalItems, refreshed.READY.totalItems]).toEqual([2, 2, 1]);

    const next = moveOrder(refreshed, preparing, 'PENDING', SAMPLE_DAY);

    expect([next.PENDING.totalItems, next.PREPARING.totalItems, next.READY.totalItems]).toEqual([2, 2, 1]);
    const all = BOARD_STATUSES.flatMap((s) => next[s].orders).filter((o) => o.orderNumber === 1042);
    expect(all).toHaveLength(1);
    expect(next.PREPARING.orders.map((o) => o.orderNumber)).toEqual([1041, 1042]);
  });

  it('leaves cards and totals to the next refresh when the order is not on any loaded page', () => {
    const start = board();
    const order = start.PENDING.orders.find((o) => o.orderNumber === 1042)!;
    start.PENDING = { orders: start.PENDING.orders.filter((o) => o.orderNumber !== 1042), totalItems: 2 };

    const next = moveOrder(start, { ...order, status: 'PREPARING' }, 'PENDING', SAMPLE_DAY);

    expect(next).toBe(start);
  });

  it('keeps the Ready column newest first and leaves totals beyond the first page intact', () => {
    const start = board();
    start.PREPARING.totalItems = 150; // only part of the column is loaded
    const order = start.PREPARING.orders[0]!;
    const next = moveOrder(start, { ...order, status: 'READY' }, 'PREPARING', SAMPLE_DAY);

    expect(next.PREPARING.totalItems).toBe(149);
    expect(next.READY.orders.map((o) => o.orderNumber)).toEqual([1041, 1039]);
  });

  it.each([
    ['one second before midnight in Istanbul', '2026-12-03T20:59:59Z', false],
    ['at midnight in Istanbul', '2026-12-03T21:00:00Z', true],
  ])('adds a newly Ready order created %s to Ready only from the restaurant day of now (#181)', (_case, createdAt, listed) => {
    const start = board();
    start.PREPARING.totalItems = 3;
    const order = { ...start.PREPARING.orders[0]!, createdAt, updatedAt: createdAt };
    start.PREPARING.orders = [order];

    const next = moveOrder(start, { ...order, status: 'READY' }, 'PREPARING', NOON_ISTANBUL);

    expect(next.PREPARING).toEqual({ orders: [], totalItems: 2 });
    if (listed) {
      expect(next.READY.orders.map((o) => o.orderNumber)).toEqual([1041, 1039]);
      expect(next.READY.totalItems).toBe(2);
    } else {
      expect(next.READY).toBe(start.READY);
    }
  });
});
