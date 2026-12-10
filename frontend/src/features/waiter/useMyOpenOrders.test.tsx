import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ListOrdersQuery, OrderPage } from '../../api/types';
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
