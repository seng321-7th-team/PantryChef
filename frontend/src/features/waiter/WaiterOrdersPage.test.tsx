import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError } from '../../api/errors';
import { figmaSampleOrders } from '../../api/mock/sampleOrders';
import type { OrdersService } from '../../api/ordersService';
import type { ListOrdersQuery, Order, OrderStatus, UserSummary } from '../../api/types';
import { WaiterOrdersPage } from './WaiterOrdersPage';

// The waiter's Orders screen with a scripted service. No API is called.

const me: UserSummary = { id: '00000000-0000-4000-8000-00000000a11c', username: 'alice', fullName: 'Alice Waiter' };
const other: UserSummary = { id: '00000000-0000-4000-8000-00000000b0b0', username: 'bob', fullName: 'Bob Waiter' };
const template = figmaSampleOrders(new Date())[0]!;

function order(orderNumber: number, status: OrderStatus, createdBy = me): Order {
  return {
    ...template,
    id: `00000000-0000-4000-8000-${String(orderNumber).padStart(12, '0')}`,
    orderNumber,
    status,
    createdBy,
    createdAt: new Date().toISOString(),
  };
}

function setup(orders: Order[], { canLateCancel = false } = {}) {
  const queries: ListOrdersQuery[] = [];
  const updateOrderStatus = vi.fn<OrdersService['updateOrderStatus']>();
  const service: Pick<OrdersService, 'listOrders' | 'updateOrderStatus'> = {
    listOrders: async (query) => {
      queries.push(query);
      const statuses = [query.status].flat();
      // Every user's orders are returned, to check that the screen keeps to the signed-in user's.
      const items = orders.filter((o) => statuses.includes(o.status));
      return { items, page: { number: 1, size: query.size, totalItems: items.length, totalPages: 1 } };
    },
    updateOrderStatus,
  };
  render(<WaiterOrdersPage mode="http" own={{ service, userId: me.id, canLateCancel }} />);
  return { queries, updateOrderStatus, user: userEvent.setup() };
}

const rows = async () =>
  within(await screen.findByRole('table'))
    .getAllByRole('rowheader')
    .map((cell) => cell.textContent);

describe("Waiter's Orders screen (#256)", () => {
  it("asks for the signed-in waiter's orders and shows only those", async () => {
    const { queries } = setup([order(1, 'PENDING'), order(2, 'CANCELLED'), order(3, 'PENDING', other), order(4, 'READY')]);
    expect(await rows()).toEqual(['#4', '#2', '#1']);
    expect(queries.map((q) => [q.status, q.createdBy, q.from !== undefined])).toEqual([
      [['PENDING', 'PREPARING'], me.id, false],
      [['READY', 'CANCELLED'], me.id, true],
    ]);
    expect(screen.getByRole('heading', { name: 'Orders', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: "Active & today's orders" })).toBeInTheDocument();
    expect(screen.queryByText(/not connected/i)).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Created by' })).toBeNull();
  });

  it('asks a waiter without the permission to contact a manager for started orders', async () => {
    setup([order(1, 'PENDING'), order(2, 'PREPARING')]);
    await rows();
    expect(screen.getByRole('button', { name: 'Cancel order #1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /order #2/ })).toBeNull();
    expect(screen.getByText('Ask a manager to cancel')).toBeInTheDocument();
  });

  it.each([
    [403, 'LATE_CANCEL_NOT_PERMITTED', /because the kitchen has already started it/],
    [404, 'NOT_FOUND', /no longer exists/],
    [409, 'INVALID_STATUS_TRANSITION', /could not be cancelled/],
  ])('shows a %i answer to a cancellation', async (status, code, message) => {
    const { updateOrderStatus, user } = setup([order(1, 'PENDING')]);
    updateOrderStatus.mockRejectedValue(new ApiProblemError(status, { type: 'about:blank', title: code, status, code }));
    await user.click(await screen.findByRole('button', { name: 'Cancel order #1' }));
    await act(async () => user.click(screen.getByRole('button', { name: 'Cancel order' })));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('says so when an order has no table', async () => {
    setup([{ ...order(1, 'PENDING'), tableLabel: '' }]);
    await rows();
    expect(screen.getByRole('cell', { name: /No table/ })).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    setup([]);
    expect(await screen.findByText('You have no active orders, and none ready or cancelled today.')).toBeInTheDocument();
  });
});
