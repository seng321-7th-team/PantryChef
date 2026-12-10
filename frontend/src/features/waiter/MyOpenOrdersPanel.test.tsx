import { act, render, screen, waitFor, within } from '@testing-library/react';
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

function renderPanel(service: MyOrdersService, userId = alice.id, options: UseMyOpenOrdersOptions = {}) {
  const props = { pollIntervalMs: LONG_POLL, now: () => NOON_5_DEC, ...options };
  const view = render(<MyOpenOrdersPanel service={service} userId={userId} options={props} />);
  return { ...view, rerenderFor: (nextUser: string) => view.rerender(<MyOpenOrdersPanel service={service} userId={nextUser} options={props} />) };
}

const list = (name: 'Pending and preparing' | 'Ready today') => screen.getByRole('region', { name: new RegExp(`^${name}`) });
const numbers = (name: 'Pending and preparing' | 'Ready today') =>
  within(list(name))
    .queryAllByRole('listitem')
    .map((row) => row.querySelector('strong')?.textContent);
const allNumbers = () => screen.queryAllByRole('listitem').map((row) => row.querySelector('strong')?.textContent);

async function loaded() {
  await screen.findByRole('region', { name: /^Pending and preparing/ });
}

describe('MyOpenOrdersPanel', () => {
  it("shows only the signed-in user's orders and asks the server for them with createdBy", async () => {
    const service = createMockOrdersService({
      orders: [
        order(1, 'PENDING', '2026-12-05T08:00:00Z'),
        order(2, 'PENDING', '2026-12-05T08:10:00Z', bob),
        order(3, 'PREPARING', '2026-12-05T08:20:00Z'),
        order(4, 'READY', '2026-12-05T08:30:00Z', bob),
        order(5, 'READY', '2026-12-05T08:40:00Z'),
        order(6, 'CANCELLED', '2026-12-05T08:50:00Z'),
      ],
    });
    renderPanel(service);
    await loaded();

    expect(numbers('Pending and preparing')).toEqual(['#3', '#1']);
    expect(numbers('Ready today')).toEqual(['#5']);
    expect(service.calls.list).toEqual([
      { status: ['PENDING', 'PREPARING'], createdBy: alice.id, sort: '-createdAt', page: 1, size: 50 },
      { status: ['READY'], createdBy: alice.id, sort: '-createdAt', page: 1, size: 50, from: '2026-12-05T00:00:00+03:00' },
    ]);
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
    expect(allNumbers()).toEqual(['#1']);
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

    expect(numbers('Pending and preparing')).toEqual(['#11', '#10']);
    expect(numbers('Ready today')).toEqual(['#14', '#13']);
    // The active query has no date limit, so the Ready limit can't hide an older active order.
    expect(service.calls.list.find((query) => query.status?.includes('PENDING'))).not.toHaveProperty('from');
  });

  it('starts a new restaurant day on the next refresh after midnight in Istanbul', async () => {
    let now = new Date('2026-12-04T20:59:00Z');
    const service = createMockOrdersService({ orders: [order(20, 'READY', '2026-12-04T10:00:00Z'), order(21, 'PENDING', '2026-12-04T10:05:00Z')] });
    const user = userEvent.setup();
    renderPanel(service, alice.id, { now: () => now });
    await loaded();
    expect(numbers('Ready today')).toEqual(['#20']);

    now = new Date('2026-12-04T21:00:30Z');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(within(list('Ready today')).getByText('No orders ready today.')).toBeInTheDocument());
    expect(numbers('Pending and preparing')).toEqual(['#21']);
    expect(service.calls.list.at(-1)).toMatchObject({ from: '2026-12-05T00:00:00+03:00' });
  });

  it('reaches every active order with Load more, and a refresh keeps the loaded pages', async () => {
    const orders = Array.from({ length: 5 }, (_, i) => order(30 + i, 'PENDING', `2026-12-0${i + 1}T09:00:00Z`));
    const service = createMockOrdersService({ orders });
    const user = userEvent.setup();
    renderPanel(service, alice.id, { pageSize: 2 });
    await loaded();
    expect(numbers('Pending and preparing')).toEqual(['#34', '#33']);
    expect(within(list('Pending and preparing')).getByText(/Showing 2 of 5/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Load more pending and preparing orders' }));
    await waitFor(() => expect(numbers('Pending and preparing')).toHaveLength(4));
    await user.click(screen.getByRole('button', { name: 'Load more pending and preparing orders' }));
    await waitFor(() => expect(numbers('Pending and preparing')).toEqual(['#34', '#33', '#32', '#31', '#30']));
    expect(screen.queryByRole('button', { name: /Load more/ })).toBeNull();

    const before = service.calls.list.length;
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(service.calls.list.length).toBeGreaterThan(before + 3));
    const pages = service.calls.list.slice(before).filter((query) => query.status?.includes('PENDING')).map((query) => query.page);
    expect(pages).toEqual([1, 2, 3]);
    expect(numbers('Pending and preparing')).toHaveLength(5);
  });

  it('keeps the shown orders and says so when a refresh fails', async () => {
    const service = createMockOrdersService({ orders: [order(40, 'PENDING', '2026-12-05T08:00:00Z'), order(41, 'READY', '2026-12-05T08:30:00Z')] });
    const user = userEvent.setup();
    renderPanel(service);
    await loaded();

    service.failNext('list', 'network');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText("Couldn't refresh your orders.")).toBeInTheDocument();
    expect(numbers('Pending and preparing')).toEqual(['#40']);
    expect(numbers('Ready today')).toEqual(['#41']);

    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.queryByText("Couldn't refresh your orders.")).toBeNull());
    expect(numbers('Pending and preparing')).toEqual(['#40']);
  });

  it('shows an error with Retry when the first load fails, then the orders', async () => {
    const service = createMockOrdersService({ orders: [order(50, 'PENDING', '2026-12-05T08:00:00Z')] });
    service.failNext('list', 'server-error');
    const user = userEvent.setup();
    renderPanel(service);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await loaded();
    expect(allNumbers()).toEqual(['#50']);
  });

  it('shows the loading state, then the empty state', async () => {
    const service = createMockOrdersService({ orders: [order(60, 'PENDING', '2026-12-05T08:00:00Z', bob)] });
    renderPanel(service);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your orders…');
    expect(await screen.findByText('You have no open orders.')).toBeInTheDocument();
    expect(allNumbers()).toEqual([]);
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
    expect(allNumbers()).toEqual(['#70']);

    // Alice's refresh is held; then Bob is the user. Alice's rows go at once, Bob's request is held too.
    holding = true;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(held).toHaveLength(2));
    rerenderFor(bob.id);
    expect(allNumbers()).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent('Loading your orders…');
    await waitFor(() => expect(held).toHaveLength(4));
    expect(held.slice(2).every((call) => call.query.createdBy === bob.id)).toBe(true);

    // Alice's late answers arrive first; they must not appear.
    await act(async () => held.slice(0, 2).forEach((call) => call.release()));
    expect(allNumbers()).toEqual([]);

    await act(async () => held.slice(2).forEach((call) => call.release()));
    await waitFor(() => expect(allNumbers()).toEqual(['#71']));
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
