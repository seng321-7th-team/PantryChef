import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { NetworkError } from '../../api/errors';
import { createMockOrdersService } from '../../api/mock/mockOrdersService';
import { figmaSampleOrders } from '../../api/mock/sampleOrders';
import type { ListOrdersQuery, Order, OrderPage, OrderStatus, UserSummary } from '../../api/types';
import { MyOpenOrdersPanel } from './MyOpenOrdersPanel';
import type { MyOrdersService, UseMyOpenOrdersOptions } from './useMyOpenOrders';

const LONG_POLL = 60_000;
/** 12:00 in Istanbul on 5 Dec 2026; the restaurant day began at 2026-12-04T21:00:00Z. */
const NOON_5_DEC = new Date('2026-12-05T09:00:00Z');

const alice: UserSummary = { id: '00000000-0000-4000-8000-00000000a11c', username: 'alice', fullName: 'Alice Waiter' };
const bob: UserSummary = { id: '00000000-0000-4000-8000-000000000b0b', username: 'bob', fullName: 'Bob Waiter' };

// Sample order #1039 of scr-02a: 2× Köfte Plate.
const template = figmaSampleOrders(new Date('2026-12-05T00:00:00Z'))[0]!;
function order(orderNumber: number, status: OrderStatus, createdAt: string, createdBy: UserSummary = alice): Order {
  return {
    ...template,
    id: `00000000-0000-4000-8000-${String(orderNumber).padStart(12, '0')}`,
    orderNumber,
    tableLabel: String(orderNumber % 10),
    status,
    createdBy,
    createdAt,
    updatedAt: createdAt,
  };
}

/** The same order without a table label (the field is optional in the contract). */
function noTable(withTable: Order): Order {
  const copy = { ...withTable };
  delete copy.tableLabel;
  return copy;
}

function renderPanel(service: MyOrdersService, userId = alice.id, options: UseMyOpenOrdersOptions = {}) {
  const props = { pollIntervalMs: LONG_POLL, now: () => NOON_5_DEC, ...options };
  const view = render(<MyOpenOrdersPanel service={service} userId={userId} options={props} />);
  return { ...view, rerenderFor: (nextUser: string) => view.rerender(<MyOpenOrdersPanel service={service} userId={nextUser} options={props} />) };
}

const rows = () => screen.queryByRole('list', { name: 'My open orders' })?.querySelectorAll('li') ?? [];
const numbers = () => [...rows()].map((row) => row.querySelector('strong')?.textContent);
/** Number and status of each row, for example `#5 Ready`. */
const statuses = () => [...rows()].map((row) => `${row.querySelector('strong')?.textContent} ${row.querySelector('.badge')?.textContent}`);

async function loaded() {
  await screen.findByRole('list', { name: 'My open orders' });
}

describe('MyOpenOrdersPanel', () => {
  it("shows the signed-in user's orders of both queries in one list, newest first, asked for with createdBy", async () => {
    const service = createMockOrdersService({
      orders: [
        order(1, 'PENDING', '2026-12-05T08:00:00Z'),
        order(2, 'PENDING', '2026-12-05T08:10:00Z', bob),
        order(3, 'PREPARING', '2026-12-05T08:20:00Z'),
        order(4, 'READY', '2026-12-05T08:30:00Z', bob),
        order(5, 'READY', '2026-12-05T08:40:00Z'),
        order(6, 'CANCELLED', '2026-12-05T08:50:00Z'),
        order(7, 'PENDING', '2026-12-05T08:35:00Z'),
      ],
    });
    renderPanel(service);
    await loaded();

    expect(screen.getByRole('heading', { name: 'My open orders' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Pending and preparing|Ready today/ })).toBeNull();
    expect(statuses()).toEqual(['#5 Ready', '#7 Pending', '#3 Preparing', '#1 Pending']);
    expect(service.calls.list).toEqual([
      { status: ['PENDING', 'PREPARING'], createdBy: alice.id, sort: '-createdAt', page: 1, size: 50 },
      { status: ['READY'], createdBy: alice.id, sort: '-createdAt', page: 1, size: 50, from: '2026-12-05T00:00:00+03:00' },
    ]);
  });

  it('shows number, table, items and status in each row, and no Cancel', async () => {
    const service = createMockOrdersService({
      orders: [order(8, 'PENDING', '2026-12-05T08:00:00Z'), noTable(order(9, 'PREPARING', '2026-12-05T08:05:00Z'))],
    });
    renderPanel(service);
    await loaded();

    const [withoutTable, withTable] = [...rows()];
    expect(withTable).toHaveTextContent('#8');
    expect(withTable).toHaveTextContent('Table 8');
    expect(withTable).toHaveTextContent('2× Köfte Plate');
    expect(withTable).toHaveTextContent('Pending');
    expect(withoutTable).toHaveTextContent('No table');
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByText(/Ask a manager to cancel/)).toBeNull();
    expect(screen.queryByTitle('Not connected in this build')).toBeNull();
  });

  it("drops another user's order even if a response contains it", async () => {
    const service: MyOrdersService = {
      async listOrders(query) {
        const items = query.status?.includes('READY') ? [] : [order(1, 'PENDING', '2026-12-05T08:00:00Z'), order(2, 'PENDING', '2026-12-05T08:10:00Z', bob)];
        return { items, page: { number: 1, size: query.size, totalItems: items.length, totalPages: 1 } };
      },
    };
    renderPanel(service);
    await loaded();
    expect(numbers()).toEqual(['#1']);
  });

  it('shows an order that moved on between the two queries once, with the later status', async () => {
    const service: MyOrdersService = {
      async listOrders(query) {
        const items = query.status?.includes('READY') ? [order(15, 'READY', '2026-12-05T08:00:00Z')] : [order(15, 'PREPARING', '2026-12-05T08:00:00Z')];
        return { items, page: { number: 1, size: query.size, totalItems: 1, totalPages: 1 } };
      },
    };
    renderPanel(service);
    await loaded();
    expect(statuses()).toEqual(['#15 Ready']);
  });

  it('keeps active orders from every date and shows Ready orders from the Istanbul day only', async () => {
    const service = createMockOrdersService({
      orders: [
        order(10, 'PENDING', '2026-12-01T09:00:00Z'),
        order(11, 'PREPARING', '2026-12-03T10:00:00Z'),
        order(12, 'READY', '2026-12-04T20:59:59Z'),
        order(13, 'READY', '2026-12-04T21:00:00Z'),
        order(14, 'READY', '2026-12-05T08:00:00Z'),
      ],
    });
    renderPanel(service);
    await loaded();

    expect(numbers()).toEqual(['#14', '#13', '#11', '#10']);
    // The active query has no date limit, so the Ready limit can't hide an older active order.
    expect(service.calls.list.find((query) => query.status?.includes('PENDING'))).not.toHaveProperty('from');
  });

  it('starts a new restaurant day on the next refresh after midnight in Istanbul', async () => {
    let now = new Date('2026-12-04T20:59:00Z');
    const service = createMockOrdersService({ orders: [order(20, 'READY', '2026-12-04T10:00:00Z'), order(21, 'PENDING', '2026-12-04T10:05:00Z')] });
    const user = userEvent.setup();
    renderPanel(service, alice.id, { now: () => now });
    await loaded();
    expect(numbers()).toEqual(['#21', '#20']);

    now = new Date('2026-12-04T21:00:30Z');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(numbers()).toEqual(['#21']));
    expect(service.calls.list.at(-1)).toMatchObject({ from: '2026-12-05T00:00:00+03:00' });
  });

  it('loads the next page of each query that has more with one Load more, and a refresh keeps the loaded pages', async () => {
    const active = Array.from({ length: 5 }, (_, i) => order(30 + i, 'PENDING', `2026-12-0${i + 1}T09:00:00Z`));
    const ready = Array.from({ length: 3 }, (_, i) => order(40 + i, 'READY', `2026-12-05T0${5 + i}:00:00Z`));
    const service = createMockOrdersService({ orders: [...active, ...ready] });
    const user = userEvent.setup();
    renderPanel(service, alice.id, { pageSize: 2 });
    await loaded();
    expect(numbers()).toEqual(['#34', '#42', '#41', '#33']);
    expect(screen.getByText(/Showing 4 of 8/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Load more/ })).toHaveLength(1);

    // Both queries have a second page.
    await user.click(screen.getByRole('button', { name: 'Load more of my open orders' }));
    await waitFor(() => expect(numbers()).toEqual(['#34', '#42', '#41', '#40', '#33', '#32', '#31']));
    // Only the active query has a third page.
    await user.click(screen.getByRole('button', { name: 'Load more of my open orders' }));
    await waitFor(() => expect(numbers()).toHaveLength(8));
    expect(numbers().at(-1)).toBe('#30');
    expect(screen.queryByRole('button', { name: /Load more/ })).toBeNull();

    const before = service.calls.list.length;
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(service.calls.list.length).toBe(before + 5));
    const pages = (status: OrderStatus) =>
      service.calls.list.slice(before).filter((query) => query.status?.includes(status)).map((query) => query.page);
    expect(pages('PENDING')).toEqual([1, 2, 3]);
    expect(pages('READY')).toEqual([1, 2]);
    expect(numbers()).toHaveLength(8);
  });

  it('keeps the shown orders and says so when a refresh fails', async () => {
    const service = createMockOrdersService({ orders: [order(40, 'PENDING', '2026-12-05T08:00:00Z'), order(41, 'READY', '2026-12-05T08:30:00Z')] });
    const user = userEvent.setup();
    renderPanel(service);
    await loaded();

    service.failNext('list', 'network');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText("Couldn't refresh your orders.")).toBeInTheDocument();
    expect(numbers()).toEqual(['#41', '#40']);

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.queryByText("Couldn't refresh your orders.")).toBeNull());
    expect(numbers()).toEqual(['#41', '#40']);
  });

  it('shows an error with Retry when the first load fails, then the orders', async () => {
    const service = createMockOrdersService({ orders: [order(50, 'PENDING', '2026-12-05T08:00:00Z')] });
    service.failNext('list', 'server-error');
    const user = userEvent.setup();
    renderPanel(service);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await loaded();
    expect(numbers()).toEqual(['#50']);
  });

  it('shows the loading state, then one empty state for both statuses', async () => {
    const service = createMockOrdersService({ orders: [order(60, 'PENDING', '2026-12-05T08:00:00Z', bob), order(61, 'READY', '2026-12-04T08:00:00Z')] });
    renderPanel(service);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your orders…');
    expect(await screen.findByText('You have no open orders.')).toBeInTheDocument();
    expect(screen.getByText('Your pending and preparing orders, and your orders that are ready today, appear here.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'My open orders' })).toBeNull();
  });

  it("never shows the previous user's orders after a change of user, also when the old answer comes late", async () => {
    const byUser: Record<string, Order[]> = {
      [alice.id]: [order(70, 'PENDING', '2026-12-05T08:00:00Z')],
      [bob.id]: [order(71, 'PENDING', '2026-12-05T08:00:00Z', bob)],
    };
    const held: Array<{ query: ListOrdersQuery; release: () => void }> = [];
    let holding = false;
    const service: MyOrdersService = {
      async listOrders(query) {
        if (holding) await new Promise<void>((release) => held.push({ query, release }));
        const items = query.status?.includes('READY') ? [] : (byUser[query.createdBy!] ?? []);
        const page: OrderPage = { items, page: { number: 1, size: query.size, totalItems: items.length, totalPages: items.length ? 1 : 0 } };
        return page;
      },
    };
    const { rerenderFor } = renderPanel(service);
    await loaded();
    expect(numbers()).toEqual(['#70']);

    // Alice's refresh is held; then Bob is the user. Alice's rows go at once, Bob's request is held too.
    holding = true;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(held).toHaveLength(2));
    rerenderFor(bob.id);
    expect(numbers()).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your orders…');
    await waitFor(() => expect(held).toHaveLength(4));
    expect(held.slice(2).every((call) => call.query.createdBy === bob.id)).toBe(true);

    // Alice's late answers arrive first; they must not appear.
    await act(async () => held.slice(0, 2).forEach((call) => call.release()));
    expect(numbers()).toEqual([]);

    await act(async () => held.slice(2).forEach((call) => call.release()));
    await waitFor(() => expect(numbers()).toEqual(['#71']));
  });

  it('keeps the first-load error separate per user', async () => {
    const failing: MyOrdersService = { listOrders: () => Promise.reject(new NetworkError()) };
    const { rerenderFor } = renderPanel(failing);
    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server.");
    rerenderFor(bob.id);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Loading your orders…');
  });
});
