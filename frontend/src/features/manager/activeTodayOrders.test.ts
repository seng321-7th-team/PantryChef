import { describe, expect, it } from 'vitest';
import { createMockOrdersService } from '../../api/mock/mockOrdersService';
import { figmaSampleOrders } from '../../api/mock/sampleOrders';
import type { Order, OrderStatus } from '../../api/types';
import { compareNewestFirst, type GroupData, groupQuery, mergeGroups } from './activeTodayOrders';

const template = figmaSampleOrders(new Date('2026-12-11T00:00:00Z'))[0]!;

function order(orderNumber: number, status: OrderStatus, createdAt: string): Order {
  return { ...template, id: `00000000-0000-4000-8000-${String(orderNumber).padStart(12, '0')}`, orderNumber, status, createdAt };
}

function group(orders: Order[], { totalPages = 1, pagesLoaded = 1, totalItems = orders.length } = {}): GroupData {
  return { orders, totalItems, totalPages, pagesLoaded };
}

const numbers = (orders: Order[]) => orders.map((o) => o.orderNumber);

describe('groupQuery', () => {
  const now = new Date('2026-12-11T09:00:00Z');

  it('asks for Pending and Preparing from every date, newest first, without from', () => {
    expect(groupQuery('active', 2, 50, now)).toEqual({ status: ['PENDING', 'PREPARING'], sort: '-createdAt', page: 2, size: 50 });
  });

  it('asks for Ready and Cancelled from the start of the Europe/Istanbul day', () => {
    expect(groupQuery('today', 1, 50, now)).toEqual({
      status: ['READY', 'CANCELLED'],
      sort: '-createdAt',
      page: 1,
      size: 50,
      from: '2026-12-11T00:00:00+03:00',
    });
  });

  it.each([
    ['one second before midnight in Istanbul', '2026-12-10T20:59:59Z', '2026-12-10T00:00:00+03:00'],
    ['at midnight in Istanbul', '2026-12-10T21:00:00Z', '2026-12-11T00:00:00+03:00'],
    // Still 10 Dec in UTC, already 11 Dec in Istanbul: the day comes from the restaurant's zone.
    ['after midnight in Istanbul, before midnight in UTC', '2026-12-10T22:30:00Z', '2026-12-11T00:00:00+03:00'],
  ])('uses the Istanbul day %s', (_label, instant, from) => {
    expect(groupQuery('today', 1, 50, new Date(instant)).from).toBe(from);
  });
});

describe('the mock applies both group queries like the server', () => {
  it('returns old active orders and only today\'s Ready and Cancelled orders, before paging', async () => {
    const service = createMockOrdersService({
      orders: [
        order(1, 'PENDING', '2026-12-09T10:00:00Z'),
        order(2, 'PREPARING', '2026-12-10T20:00:00Z'),
        order(3, 'READY', '2026-12-10T20:59:00Z'), // 23:59 Istanbul on 10 Dec
        order(4, 'CANCELLED', '2026-12-10T12:00:00Z'),
        order(5, 'READY', '2026-12-10T21:00:00Z'), // 00:00 Istanbul on 11 Dec
        order(6, 'CANCELLED', '2026-12-11T08:00:00Z'),
        order(7, 'PENDING', '2026-12-11T08:30:00Z'),
      ],
    });
    const now = new Date('2026-12-11T09:00:00Z');
    const active = await service.listOrders(groupQuery('active', 1, 1, now));
    expect(numbers(active.items)).toEqual([7]);
    expect(active.page).toMatchObject({ totalItems: 3, totalPages: 3 });
    const today = await service.listOrders(groupQuery('today', 1, 10, now));
    expect(numbers(today.items)).toEqual([6, 5]);
  });
});

describe('mergeGroups', () => {
  it('sorts both groups newest first when every page is loaded; same instant by order number', () => {
    const merged = mergeGroups({
      active: group([order(10, 'PENDING', '2026-12-11T08:00:00Z'), order(3, 'PREPARING', '2026-12-01T08:00:00Z')]),
      today: group([order(12, 'READY', '2026-12-11T08:00:00Z'), order(11, 'CANCELLED', '2026-12-11T07:00:00Z')]),
    });
    expect(numbers(merged.orders)).toEqual([12, 10, 11, 3]);
    expect(merged).toMatchObject({ hasMore: false, blocking: [], totalItems: 4 });
  });

  it('shows only orders newer than the last loaded order of a group with more pages', () => {
    // active has another page: an order on it may be newer than #20, so #20 and older wait.
    const merged = mergeGroups({
      active: group([order(31, 'PENDING', '2026-12-11T09:00:00Z'), order(30, 'PENDING', '2026-12-11T06:00:00Z')], {
        totalPages: 2,
        totalItems: 3,
      }),
      today: group([order(21, 'READY', '2026-12-11T07:00:00Z'), order(20, 'READY', '2026-12-11T05:00:00Z')]),
    });
    expect(numbers(merged.orders)).toEqual([31, 21]);
    expect(merged).toMatchObject({ hasMore: true, blocking: ['active'], totalItems: 5 });
  });

  it('holds back orders created at the same instant as the limit, because the next page may hold more of them', () => {
    const merged = mergeGroups({
      active: group([order(31, 'PENDING', '2026-12-11T09:00:00Z'), order(30, 'PENDING', '2026-12-11T06:00:00Z')], { totalPages: 2 }),
      today: group([order(25, 'READY', '2026-12-11T06:00:00Z')]),
    });
    expect(numbers(merged.orders)).toEqual([31]);
  });

  it('no longer limits the list once a group is exhausted, while the other still has pages', () => {
    const today = group([order(21, 'READY', '2026-12-11T07:00:00Z')]);
    const merged = mergeGroups({
      active: group([order(31, 'PENDING', '2026-12-11T09:00:00Z'), order(30, 'PENDING', '2026-12-11T06:00:00Z')], { totalPages: 3 }),
      today,
    });
    expect(numbers(merged.orders)).toEqual([31, 21]);
    expect(merged.blocking).toEqual(['active']);
  });

  it('uses the newest limit when both groups have more pages, and names every group at that limit', () => {
    const at = '2026-12-11T06:00:00Z';
    const merged = mergeGroups({
      active: group([order(31, 'PENDING', '2026-12-11T09:00:00Z'), order(30, 'PENDING', at)], { totalPages: 2 }),
      today: group([order(21, 'READY', '2026-12-11T08:00:00Z'), order(20, 'READY', at)], { totalPages: 2 }),
    });
    expect(numbers(merged.orders)).toEqual([31, 21]);
    expect(merged.blocking).toEqual(['active', 'today']);
  });

  it('shows nothing while a group with more pages has none loaded', () => {
    const merged = mergeGroups({
      active: group([], { totalPages: 1, pagesLoaded: 0, totalItems: 1 }),
      today: group([order(21, 'READY', '2026-12-11T08:00:00Z')]),
    });
    expect(merged.orders).toEqual([]);
    expect(merged.blocking).toEqual(['active']);
  });

  it('shows an order once, with the later status, when it is in both groups or twice in one', () => {
    const preparing = order(40, 'PREPARING', '2026-12-11T08:00:00Z');
    const merged = mergeGroups({
      active: group([preparing, preparing]),
      today: group([{ ...preparing, status: 'READY' }]),
    });
    expect(merged.orders).toHaveLength(1);
    expect(merged.orders[0]!.status).toBe('READY');
  });

  it('breaks ties on createdAt by order number, then by id', () => {
    const a = order(5, 'PENDING', '2026-12-11T08:00:00Z');
    const b = order(6, 'PENDING', '2026-12-11T08:00:00Z');
    expect([a, b].sort(compareNewestFirst)).toEqual([b, a]);
    const c = { ...a, id: 'b' };
    const d = { ...a, id: 'a' };
    expect([c, d].sort(compareNewestFirst)).toEqual([d, c]);
  });
});
