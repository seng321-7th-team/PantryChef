import { describe, expect, it } from 'vitest';
import { ApiProblemError } from '../errors';
import type { ListOrdersQuery, Order, OrderStatus, UserSummary } from '../types';
import { createMockOrdersService } from './mockOrdersService';
import { figmaSampleOrders, sampleWaiter } from './sampleOrders';

// GET /orders in the mock: filters before paging, as the contract describes. Mock tests only.

const otherWaiter: UserSummary = { id: '00000000-0000-4000-8000-000000000102', username: 'waiter02', fullName: 'Other Waiter' };
const template = figmaSampleOrders()[0]!;
const STATUSES: OrderStatus[] = ['PENDING', 'PREPARING', 'READY', 'CANCELLED'];

/** 120 orders: two waiters, every status, spread over 2, 3 and 4 December (UTC), one per 30 minutes. */
function orders(): Order[] {
  return Array.from({ length: 120 }, (_, i) => {
    const createdAt = new Date(Date.UTC(2026, 11, 2, 0, 0) + i * 30 * 60_000).toISOString();
    return {
      ...structuredClone(template),
      id: `00000000-0000-4000-9000-${String(5000 + i).padStart(12, '0')}`,
      orderNumber: 5000 + i,
      status: STATUSES[i % 4]!,
      createdBy: i % 3 === 0 ? otherWaiter : sampleWaiter,
      createdAt,
      updatedAt: createdAt,
    };
  });
}

const all = orders();
const expected = (keep: (order: Order) => boolean, direction: 1 | -1) =>
  all.filter(keep).sort((a, b) => direction * a.createdAt.localeCompare(b.createdAt));

const myOpenOrders: ListOrdersQuery = {
  status: ['PENDING', 'PREPARING', 'READY'],
  createdBy: sampleWaiter.id,
  from: '2026-12-03T00:00:00Z',
  to: '2026-12-04T00:00:00Z',
  sort: '-createdAt',
  page: 1,
  size: 10,
};

describe('mock listOrders', () => {
  it('applies status, createdBy, from and to before paging', async () => {
    const mock = createMockOrdersService({ orders: all });
    const inScope = (o: Order) =>
      o.status !== 'CANCELLED' &&
      o.createdBy.id === sampleWaiter.id &&
      o.createdAt >= '2026-12-03T00:00:00.000Z' &&
      o.createdAt < '2026-12-04T00:00:00.000Z';
    const wanted = expected(inScope, -1);

    const first = await mock.listOrders(myOpenOrders);
    const second = await mock.listOrders({ ...myOpenOrders, page: 2 });
    const last = await mock.listOrders({ ...myOpenOrders, page: 4 });

    expect(wanted).toHaveLength(24);
    expect(first.page).toEqual({ number: 1, size: 10, totalItems: 24, totalPages: 3 });
    expect([...first.items, ...second.items].map((o) => o.orderNumber)).toEqual(wanted.slice(0, 20).map((o) => o.orderNumber));
    expect(first.items.every(inScope)).toBe(true);
    expect(last.items).toEqual([]);
  });

  it('finds the waiter\'s orders that an unfiltered first page would not contain', async () => {
    const mock = createMockOrdersService({ orders: all });
    const unfiltered = await mock.listOrders({ sort: 'createdAt', page: 1, size: 10 });
    const mine = await mock.listOrders({ createdBy: sampleWaiter.id, sort: 'createdAt', page: 1, size: 100 });

    expect(unfiltered.page.totalItems).toBe(120);
    expect(mine.page.totalItems).toBe(80);
    expect(mine.items.filter((o) => !unfiltered.items.some((u) => u.id === o.id)).length).toBeGreaterThan(70);
  });

  it('treats one status like a list of one, and no status as every status', async () => {
    const mock = createMockOrdersService({ orders: all });
    const single = await mock.listOrders({ status: 'READY', sort: 'createdAt', page: 1, size: 100 });
    const list = await mock.listOrders({ status: ['READY'], sort: 'createdAt', page: 1, size: 100 });
    const twice = await mock.listOrders({ status: ['READY', 'READY', 'PENDING'], sort: 'createdAt', page: 1, size: 100 });
    const none = await mock.listOrders({ sort: 'createdAt', page: 1, size: 100 });

    expect(single).toEqual(list);
    expect(single.page.totalItems).toBe(30);
    expect(twice.page.totalItems).toBe(60);
    expect(none.page.totalItems).toBe(120);
  });

  it('includes from and excludes to, and keeps createdAt order in both directions', async () => {
    const mock = createMockOrdersService({ orders: all });
    const window = { from: all[48]!.createdAt, to: all[52]!.createdAt, page: 1, size: 100 };
    const oldest = await mock.listOrders({ ...window, sort: 'createdAt' });
    const newest = await mock.listOrders({ ...window, sort: '-createdAt' });

    expect(oldest.items.map((o) => o.orderNumber)).toEqual([5048, 5049, 5050, 5051]);
    expect(newest.items.map((o) => o.orderNumber)).toEqual([5051, 5050, 5049, 5048]);
  });

  it.each([
    [{ createdBy: 'waiter01' }, 'createdBy'],
    [{ from: '2026-12-03' }, 'from'],
    [{ to: 'tomorrow' }, 'to'],
    [{ from: '2026-02-30T00:00:00Z' }, 'from'],
    [{ from: '2026-02-29T00:00:00Z' }, 'from'],
    [{ to: '2026-12-03T24:00:00Z' }, 'to'],
  ])('answers 400 VALIDATION_FAILED for %o', async (invalid, field) => {
    const mock = createMockOrdersService({ orders: all });
    const error = await mock.listOrders({ sort: 'createdAt', page: 1, size: 20, ...invalid }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect((error as ApiProblemError).status).toBe(400);
    expect((error as ApiProblemError).problem?.errors?.map((e) => e.field)).toEqual([field]);
  });

  it('matches createdBy by value, also when it is written in upper case', async () => {
    const mock = createMockOrdersService({ orders: all });
    const lower = await mock.listOrders({ createdBy: sampleWaiter.id, sort: 'createdAt', page: 1, size: 100 });
    const upper = await mock.listOrders({ createdBy: sampleWaiter.id.toUpperCase(), sort: 'createdAt', page: 1, size: 100 });
    expect(lower.page.totalItems).toBe(80);
    expect(upper).toEqual(lower);
  });

  it('rejects an empty status list like the HTTP adapter, before any simulated request', async () => {
    const mock = createMockOrdersService({ orders: all, listLatencyMs: 60_000 });
    await expect(mock.listOrders({ status: [], sort: 'createdAt', page: 1, size: 20 })).rejects.toBeInstanceOf(RangeError);
    expect(mock.calls.list).toHaveLength(0);
  });

  it('gives the same window for equal instants written with different offsets', async () => {
    const mock = createMockOrdersService({ orders: all });
    const query = { sort: 'createdAt' as const, page: 1, size: 100 };
    const utc = await mock.listOrders({ ...query, from: '2026-12-03T00:00:00Z', to: '2026-12-03T06:00:00Z' });
    const istanbul = await mock.listOrders({ ...query, from: '2026-12-03T03:00:00+03:00', to: '2026-12-03T09:00:00+03:00' });
    const newYork = await mock.listOrders({ ...query, from: '2026-12-02T19:00:00-05:00', to: '2026-12-03T01:00:00-05:00' });
    expect(utc.items.map((o) => o.orderNumber)).toEqual(Array.from({ length: 12 }, (_, i) => 5048 + i));
    expect(istanbul).toEqual(utc);
    expect(newYork).toEqual(utc);
  });

  it('accepts a leap day in a leap year', async () => {
    const mock = createMockOrdersService({ orders: all });
    const page = await mock.listOrders({ from: '2028-02-29T00:00:00Z', sort: 'createdAt', page: 1, size: 20 });
    expect(page.page.totalItems).toBe(0);
  });

  it('answers the kitchen board\'s single-status queries as before', async () => {
    const mock = createMockOrdersService({ orders: figmaSampleOrders() });
    const pending = await mock.listOrders({ status: 'PENDING', sort: 'createdAt', page: 1, size: 100 });
    const ready = await mock.listOrders({ status: 'READY', sort: '-createdAt', page: 1, size: 100 });
    expect(pending.items.map((o) => o.orderNumber)).toEqual([1040, 1042, 1043]);
    expect(ready.items.map((o) => o.orderNumber)).toEqual([1039]);
    expect(mock.calls.list[0]).toEqual({ status: 'PENDING', sort: 'createdAt', page: 1, size: 100 });
  });
});
