import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { figmaSampleOrders } from '../../api/mock/sampleOrders';
import type { ListOrdersQuery, Order, OrderPage } from '../../api/types';
import { MyOpenOrdersPanel } from './MyOpenOrdersPanel';
import { MY_ORDERS_PAGE_SIZE, myOrdersQuery, type MyOrdersService } from './useMyOpenOrders';

// The `GET /orders` queries of "My open orders" (#156): what the hook asks the server for.

const WAITER = '00000000-0000-4000-8000-000000000201';
// 12:00 in Istanbul (UTC+3) on 10 Dec, and 00:30 in Istanbul on 11 Dec (still 10 Dec in UTC).
const NOON_10_DEC = new Date('2026-12-10T09:00:00Z');
const AFTER_MIDNIGHT_11_DEC = new Date('2026-12-10T21:30:00Z');

describe('myOrdersQuery', () => {
  it('asks for Pending and Preparing orders of the user, newest first, without a date limit', () => {
    expect(myOrdersQuery('active', WAITER, 1, MY_ORDERS_PAGE_SIZE, NOON_10_DEC)).toEqual({
      status: ['PENDING', 'PREPARING'],
      createdBy: WAITER,
      sort: '-createdAt',
      page: 1,
      size: 50,
    });
  });

  it('asks for Ready orders of the user created since the start of the Istanbul restaurant day', () => {
    expect(myOrdersQuery('ready', WAITER, 1, MY_ORDERS_PAGE_SIZE, NOON_10_DEC)).toEqual({
      status: ['READY'],
      createdBy: WAITER,
      sort: '-createdAt',
      page: 1,
      size: 50,
      from: '2026-12-10T00:00:00+03:00',
    });
  });

  it('uses the Istanbul day, not the UTC day, just after midnight', () => {
    expect(myOrdersQuery('ready', WAITER, 1, MY_ORDERS_PAGE_SIZE, AFTER_MIDNIGHT_11_DEC).from).toBe('2026-12-11T00:00:00+03:00');
    expect(myOrdersQuery('active', WAITER, 1, MY_ORDERS_PAGE_SIZE, AFTER_MIDNIGHT_11_DEC)).not.toHaveProperty('from');
  });

  it('passes the page number for Load more and never sets `to`', () => {
    const query = myOrdersQuery('ready', WAITER, 3, MY_ORDERS_PAGE_SIZE, NOON_10_DEC);
    expect(query.page).toBe(3);
    expect(query).not.toHaveProperty('to');
  });

  it('uses a page size of 50', () => {
    expect(MY_ORDERS_PAGE_SIZE).toBe(50);
  });
});

describe('useMyOpenOrders requests', () => {
  it('sends exactly the two queries on the first load', async () => {
    const queries: ListOrdersQuery[] = [];
    const empty = (query: ListOrdersQuery): OrderPage => ({
      items: [],
      page: { number: query.page, size: query.size, totalItems: 0, totalPages: 0 },
    });
    const service: MyOrdersService = {
      listOrders: (query) => {
        queries.push(query);
        return Promise.resolve(empty(query));
      },
    };
    render(<MyOpenOrdersPanel service={service} userId={WAITER} options={{ now: () => NOON_10_DEC, pollIntervalMs: 3_600_000 }} />);
    expect(await screen.findByText('You have no open orders.')).toBeInTheDocument();

    expect(queries).toHaveLength(2);
    expect(queries).toEqual(
      expect.arrayContaining([
        { status: ['PENDING', 'PREPARING'], createdBy: WAITER, sort: '-createdAt', page: 1, size: 50 },
        { status: ['READY'], createdBy: WAITER, sort: '-createdAt', page: 1, size: 50, from: '2026-12-10T00:00:00+03:00' },
      ]),
    );
  });
});

describe('useMyOpenOrders Load more', () => {
  it('asks both lists for their next page in one request group, so no request is cancelled', async () => {
    const template = figmaSampleOrders(new Date('2026-12-10T00:00:00Z'))[0]!;
    const waiter = { id: WAITER, username: 'waiter01', fullName: 'Demo Waiter' };
    const make = (n: number, status: Order['status']): Order => ({
      ...template,
      id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      orderNumber: n,
      status,
      createdBy: waiter,
      createdAt: `2026-12-10T0${n % 9}:00:00Z`,
    });
    const active = [1, 2, 3].map((n) => make(n, 'PENDING'));
    const ready = [4, 5, 6].map((n) => make(n, 'READY'));
    const sent: Array<{ query: ListOrdersQuery; signal: AbortSignal | undefined }> = [];
    const service: MyOrdersService = {
      listOrders: (query, options) => {
        sent.push({ query, signal: options?.signal });
        const all = query.status?.includes('READY') ? ready : active;
        const items = all.slice((query.page - 1) * query.size, query.page * query.size);
        return Promise.resolve({ items, page: { number: query.page, size: query.size, totalItems: all.length, totalPages: Math.ceil(all.length / query.size) } });
      },
    };
    const user = userEvent.setup();
    render(<MyOpenOrdersPanel service={service} userId={WAITER} options={{ now: () => NOON_10_DEC, pollIntervalMs: 3_600_000, pageSize: 2 }} />);
    await screen.findByText(/Showing 4 of 6/);
    const before = sent.length;

    await user.click(screen.getByRole('button', { name: 'Load more of my open orders' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Load more/ })).toBeNull());

    const click = sent.slice(before);
    // One refresh: pages 1 and 2 of each list, and nothing of it was cancelled.
    expect(click.map(({ query }) => `${[query.status].flat().join('+')} p${query.page}`).sort()).toEqual(
      ['PENDING+PREPARING p1', 'PENDING+PREPARING p2', 'READY p1', 'READY p2'].sort(),
    );
    expect(click.every(({ signal }) => signal !== undefined && !signal.aborted)).toBe(true);
  });
});

describe('useMyOpenOrders clock option', () => {
  it('does not send another request when re-rendered with a new inline now, and the next refresh uses the latest clock', async () => {
    const queries: ListOrdersQuery[] = [];
    const service: MyOrdersService = {
      listOrders: (query) => {
        queries.push(query);
        return Promise.resolve({ items: [], page: { number: query.page, size: query.size, totalItems: 0, totalPages: 0 } });
      },
    };
    const panel = (clock: Date) => (
      <MyOpenOrdersPanel service={service} userId={WAITER} options={{ now: () => clock, pollIntervalMs: 3_600_000 }} />
    );
    const user = userEvent.setup();
    const view = render(panel(NOON_10_DEC));
    expect(await screen.findByText('You have no open orders.')).toBeInTheDocument();
    expect(queries).toHaveLength(2);

    // A new function on every render, as an inline option would give.
    view.rerender(panel(NOON_10_DEC));
    view.rerender(panel(AFTER_MIDNIGHT_11_DEC));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(queries).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(queries).toHaveLength(4));
    expect(queries.slice(2).find((query) => query.status?.includes('READY'))?.from).toBe('2026-12-11T00:00:00+03:00');
  });
});
