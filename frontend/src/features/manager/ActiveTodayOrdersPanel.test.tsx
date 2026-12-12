import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import { createMockOrdersService } from '../../api/mock/mockOrdersService';
import { figmaSampleOrders } from '../../api/mock/sampleOrders';
import type { OrdersService } from '../../api/ordersService';
import type { Order, OrderStatus, OrderStatusUpdate, UserSummary } from '../../api/types';
import { ActiveTodayOrdersPanel } from './ActiveTodayOrdersPanel';

// The manager's list with the in-memory mock for GET /orders and a scripted updateOrderStatus: each
// cancel request waits until the test answers it. No API is called.

const NOW = new Date('2026-12-11T09:00:00Z'); // 12:00 in Istanbul
const waiter: UserSummary = { id: '00000000-0000-4000-8000-00000000a11c', username: 'alice', fullName: 'Alice Waiter' };
const template = figmaSampleOrders(new Date('2026-12-11T00:00:00Z'))[0]!;

function order(orderNumber: number, status: OrderStatus, createdAt: string): Order {
  return {
    ...template,
    id: `00000000-0000-4000-8000-${String(orderNumber).padStart(12, '0')}`,
    orderNumber,
    tableLabel: '4',
    status,
    createdBy: waiter,
    createdAt,
    totalPrice: 120,
  };
}

interface Sent {
  orderId: string;
  update: OrderStatusUpdate;
  key: string;
  resolve: (order: Order) => void;
  reject: (error: unknown) => void;
}

function setup(orders: Order[], { pageSize = 50, canLateCancel = true } = {}) {
  const list = createMockOrdersService({ orders });
  const sent: Sent[] = [];
  let n = 0;
  const service: Pick<OrdersService, 'listOrders' | 'updateOrderStatus'> = {
    listOrders: (query, options) => list.listOrders(query, options),
    updateOrderStatus: (orderId, update, key) =>
      new Promise((resolve, reject) => sent.push({ orderId, update: { ...update }, key, resolve, reject })),
  };
  const user = userEvent.setup();
  render(
    <ActiveTodayOrdersPanel
      service={service}
      canLateCancel={canLateCancel}
      createIdempotencyKey={() => `key-${++n}`}
      options={{ now: () => NOW, pollIntervalMs: 3_600_000, pageSize }}
    />,
  );
  return { list, sent, user };
}

const problem = (status: number, code: string) => new ApiProblemError(status, { type: 'about:blank', title: code, status, code });

async function settle(send: Sent, outcome: { order?: Order; error?: unknown }) {
  await act(async () => (outcome.error !== undefined ? send.reject(outcome.error) : send.resolve(outcome.order!)));
}

async function shownNumbers() {
  const table = await screen.findByRole('table');
  return within(table)
    .getAllByRole('rowheader')
    .map((cell) => cell.textContent);
}

describe('ActiveTodayOrdersPanel (#135)', () => {
  it('shows active orders from every day and only today\'s ready and cancelled orders, newest first', async () => {
    const { list } = setup([
      order(1, 'PENDING', '2026-12-08T10:00:00Z'),
      order(2, 'PREPARING', '2026-12-10T20:00:00Z'),
      order(3, 'READY', '2026-12-10T20:59:00Z'), // 23:59 in Istanbul yesterday
      order(4, 'CANCELLED', '2026-12-10T12:00:00Z'),
      order(5, 'READY', '2026-12-10T21:00:00Z'), // 00:00 in Istanbul today
      order(6, 'CANCELLED', '2026-12-11T08:00:00Z'),
      order(7, 'PENDING', '2026-12-11T08:30:00Z'),
    ]);
    expect(screen.getByRole('heading', { name: "Active & today's orders" })).toBeInTheDocument();
    expect(screen.getByText('Loading orders…')).toBeInTheDocument();
    expect(await shownNumbers()).toEqual(['#7', '#6', '#5', '#2', '#1']);
    expect(list.calls.list.map(({ status, from, sort }) => ({ status, from, sort }))).toEqual([
      { status: ['PENDING', 'PREPARING'], from: undefined, sort: '-createdAt' },
      { status: ['READY', 'CANCELLED'], from: '2026-12-11T00:00:00+03:00', sort: '-createdAt' },
    ]);

    const oldest = screen.getByRole('rowheader', { name: '#1' }).closest('tr')!;
    expect(oldest).toHaveTextContent('08/12/2026');
    expect(oldest).toHaveTextContent('Alice Waiter');
    expect(oldest).toHaveTextContent('120.00 TRY');
  });

  it('offers Cancel on Pending, Late cancel on Preparing and Ready, and nothing on Cancelled', async () => {
    setup([
      order(1, 'PENDING', '2026-12-11T08:00:00Z'),
      order(2, 'PREPARING', '2026-12-11T07:00:00Z'),
      order(3, 'READY', '2026-12-11T06:00:00Z'),
      order(4, 'CANCELLED', '2026-12-11T05:00:00Z'),
    ]);
    await shownNumbers();
    expect(screen.getByRole('button', { name: 'Cancel order #1' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Late cancel order #2' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Late cancel order #3' })).toBeEnabled();
    expect(within(screen.getByRole('rowheader', { name: '#4' }).closest('tr')!).queryByRole('button')).toBeNull();
    expect(screen.queryByText('Ask a manager to cancel')).toBeNull();
  });

  describe('paging across both groups', () => {
    const active = [
      order(11, 'PENDING', '2026-12-11T09:00:00Z'),
      order(12, 'PENDING', '2026-12-11T07:00:00Z'),
      order(13, 'PREPARING', '2026-12-11T05:00:00Z'),
      order(14, 'PENDING', '2026-12-11T03:00:00Z'),
    ];
    const today = [order(21, 'READY', '2026-12-11T08:00:00Z'), order(22, 'CANCELLED', '2026-12-11T05:00:00Z')];

    it('shows only a sorted prefix, then Load more completes it once the other group is exhausted, including a tie', async () => {
      const { user } = setup([...active, ...today], { pageSize: 2 });
      // Page 1 of "active" ends at 07:00 and it has more, so only newer orders are shown.
      expect(await shownNumbers()).toEqual(['#11', '#21']);
      expect(screen.getByText(/Showing 2 of 6/)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Load more orders' }));
      // #22 and #13 were both created at 05:00: the higher order number first.
      await waitFor(async () => expect(await shownNumbers()).toEqual(['#11', '#21', '#12', '#22', '#13', '#14']));
      expect(screen.queryByRole('button', { name: 'Load more orders' })).toBeNull();
    });

    it('loads further pages by itself until an order can be shown', async () => {
      const { list } = setup(
        [order(11, 'PENDING', '2026-12-11T09:00:00Z'), order(12, 'PENDING', '2026-12-11T08:00:00Z'), order(21, 'READY', '2026-12-11T08:30:00Z')],
        { pageSize: 1 },
      );
      // Page 1 of each group: #11 limits the list to orders after 09:00, so page 2 of "active" is read too.
      expect(await shownNumbers()).toEqual(['#11', '#21', '#12']);
      expect(list.calls.list.map(({ status, page }) => [status![0], page])).toEqual([
        ['PENDING', 1],
        ['READY', 1],
        ['PENDING', 2],
      ]);
    });

    it('holds back a tie that straddles page boundaries until it can be sorted, with no order lost or repeated', async () => {
      const tie = '2026-12-11T06:00:00Z';
      // The mock keeps this order among equal times, so the first pages bring the lower numbers:
      // the rows not loaded yet sort before the loaded ones.
      const { list, user } = setup(
        [
          order(31, 'PENDING', '2026-12-11T09:00:00Z'), // active page 1
          order(32, 'PENDING', tie), // active page 1
          order(33, 'PREPARING', tie), // active page 2
          order(34, 'PENDING', tie), // active page 2
          order(35, 'PENDING', '2026-12-11T03:00:00Z'), // active page 3
          order(41, 'READY', '2026-12-11T08:00:00Z'), // today page 1
          order(36, 'CANCELLED', tie), // today page 1
          order(30, 'READY', '2026-12-11T02:00:00Z'), // today page 2
        ],
        { pageSize: 2 },
      );
      // Both groups have more pages and end at the tied time, so no tied order is shown yet.
      expect(await shownNumbers()).toEqual(['#31', '#41']);
      expect(list.calls.list).toHaveLength(2);

      await user.click(screen.getByRole('button', { name: 'Load more orders' }));
      const all = ['#31', '#41', '#36', '#34', '#33', '#32', '#35', '#30'];
      await waitFor(async () => expect(await shownNumbers()).toEqual(all));

      // A refresh reads the same five pages again and keeps the order.
      const before = list.calls.list.length;
      await user.click(screen.getByRole('button', { name: 'Refresh' }));
      await waitFor(() => expect(list.calls.list.length).toBe(before + 5));
      expect(await shownNumbers()).toEqual(all);
    });

    it('keeps the loaded pages on a refresh', async () => {
      const { list, user } = setup([...active, ...today], { pageSize: 2 });
      await shownNumbers();
      await user.click(screen.getByRole('button', { name: 'Load more orders' }));
      await waitFor(async () => expect(await shownNumbers()).toHaveLength(6));
      const before = list.calls.list.length;
      await user.click(screen.getByRole('button', { name: 'Refresh' }));
      await waitFor(() => expect(list.calls.list.length).toBe(before + 3));
      expect(await shownNumbers()).toHaveLength(6);
    });
  });

  describe('states', () => {
    it('shows the empty state', async () => {
      setup([order(3, 'READY', '2026-12-10T12:00:00Z')]);
      expect(await screen.findByText('No active orders, and no orders ready or cancelled today.')).toBeInTheDocument();
    });

    it('offers Retry after a failed first load and loads on Retry', async () => {
      const list = createMockOrdersService({ orders: [order(1, 'PENDING', '2026-12-11T08:00:00Z')] });
      list.failNext('list', 'network');
      const user = userEvent.setup();
      render(
        <ActiveTodayOrdersPanel service={list} canLateCancel options={{ now: () => NOW, pollIntervalMs: 3_600_000 }} />,
      );
      await user.click(await screen.findByRole('button', { name: 'Retry' }));
      expect(await shownNumbers()).toEqual(['#1']);
    });

    it('keeps the orders and warns when a refresh fails', async () => {
      const { list, user } = setup([order(1, 'PENDING', '2026-12-11T08:00:00Z')]);
      await shownNumbers();
      list.failNext('list', 'server-error');
      await user.click(screen.getByRole('button', { name: 'Refresh' }));
      expect(await screen.findByText("Couldn't refresh the orders.")).toBeInTheDocument();
      expect(await shownNumbers()).toEqual(['#1']);
    });
  });

  describe('cancel', () => {
    it('cancels a Pending order with an optional reason and reads the list again', async () => {
      const pending = order(1, 'PENDING', '2026-12-11T08:00:00Z');
      const { list, sent, user } = setup([pending]);
      await user.click(await screen.findByRole('button', { name: 'Cancel order #1' }));
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAccessibleName('Cancel order #1?');
      expect(within(dialog).getByLabelText('Reason (optional)')).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      expect(sent[0]).toMatchObject({ orderId: pending.id, update: { status: 'CANCELLED' }, key: 'key-1' });

      const before = list.calls.list.length;
      await settle(sent[0]!, { order: { ...pending, status: 'CANCELLED' } });
      expect(screen.getByText('Order #1 cancelled.')).toBeInTheDocument();
      await waitFor(() => expect(list.calls.list.length).toBeGreaterThan(before));
    });

    it.each([
      ['PREPARING', 'Late cancel order #2'],
      ['READY', 'Late cancel order #2'],
    ] as const)('late-cancels a %s order only with a reason of 3–500 characters', async (status, name) => {
      const { sent, user } = setup([order(2, status, '2026-12-11T08:00:00Z')]);
      await user.click(await screen.findByRole('button', { name }));
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAccessibleName('Late cancellation: order #2');
      expect(dialog).toHaveTextContent('Consumed ingredients will not be returned to stock.');
      const reason = within(dialog).getByLabelText('Reason (required, 3–500 characters)');

      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      expect(sent).toHaveLength(0);
      await user.type(reason, 'ab');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      expect(sent).toHaveLength(0);
      expect(reason).toHaveAccessibleDescription(expect.stringContaining('3–500 characters'));

      await user.type(reason, 'c guest left');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      expect(sent).toHaveLength(1);
      expect(sent[0]!.update).toEqual({ status: 'CANCELLED', reason: 'abc guest left' });
    });

    it('keeps an order locked after an unclear answer until a refresh succeeds', async () => {
      const pending = order(1, 'PENDING', '2026-12-11T08:00:00Z');
      const { list, sent, user } = setup([pending]);
      await user.click(await screen.findByRole('button', { name: 'Cancel order #1' }));
      const dialog = screen.getByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      list.failNext('list', 'network');
      await settle(sent[0]!, { error: new NetworkError() });
      expect(within(dialog).getByRole('alert')).toHaveTextContent('The cancellation may have been recorded.');

      await user.click(within(dialog).getByRole('button', { name: 'Close' }));
      const row = screen.getByRole('rowheader', { name: '#1' }).closest('tr')!;
      expect(within(row).queryByRole('button')).toBeNull();
      expect(row).toHaveTextContent('Cancellation not confirmed');
      const failed = (await screen.findByText("The list couldn't be refreshed.")).closest('[role="alert"]') as HTMLElement;
      expect(failed).toHaveTextContent('Order #1 may already be cancelled');

      await user.click(within(failed).getByRole('button', { name: 'Refresh' }));
      expect(await screen.findByRole('button', { name: 'Cancel order #1' })).toBeEnabled();
    });

    it.each([
      [409, 'INVALID_STATUS_TRANSITION', 'Order #1 could not be cancelled.'],
      [404, 'RESOURCE_NOT_FOUND', 'Order #1 no longer exists.'],
    ])('closes the dialog on %i %s and says a refresh was requested', async (status, code, text) => {
      const { sent, user } = setup([order(1, 'PENDING', '2026-12-11T08:00:00Z')]);
      await user.click(await screen.findByRole('button', { name: 'Cancel order #1' }));
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel order' }));
      await settle(sent[0]!, { error: problem(status, code) });
      expect(screen.queryByRole('dialog')).toBeNull();
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(text);
      expect(alert).toHaveTextContent('A refresh of the list was requested.');
    });

    it('turns into a late cancellation on 422 CANCELLATION_REASON_REQUIRED and uses a new key', async () => {
      const { sent, user } = setup([order(1, 'PENDING', '2026-12-11T08:00:00Z')]);
      await user.click(await screen.findByRole('button', { name: 'Cancel order #1' }));
      const dialog = screen.getByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      await settle(sent[0]!, { error: problem(422, 'CANCELLATION_REASON_REQUIRED') });
      expect(dialog).toHaveAccessibleName('Late cancellation: order #1');
      await user.type(within(dialog).getByLabelText('Reason (required, 3–500 characters)'), 'Guest left');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      expect(sent[1]!.key).not.toBe(sent[0]!.key);
    });

    it('uses a new key after 422 IDEMPOTENCY_KEY_REUSED', async () => {
      const { sent, user } = setup([order(1, 'PENDING', '2026-12-11T08:00:00Z')]);
      await user.click(await screen.findByRole('button', { name: 'Cancel order #1' }));
      const dialog = screen.getByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      await settle(sent[0]!, { error: problem(422, 'IDEMPOTENCY_KEY_REUSED') });
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      expect(sent[1]!.key).not.toBe(sent[0]!.key);
    });

    it('shows 403 LATE_CANCEL_NOT_PERMITTED as a notice and reads the list again', async () => {
      const { sent, user } = setup([order(2, 'PREPARING', '2026-12-11T08:00:00Z')]);
      await user.click(await screen.findByRole('button', { name: 'Late cancel order #2' }));
      const dialog = screen.getByRole('dialog');
      await user.type(within(dialog).getByLabelText('Reason (required, 3–500 characters)'), 'Guest left');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      await settle(sent[0]!, { error: problem(403, 'LATE_CANCEL_NOT_PERMITTED') });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('alert')).toHaveTextContent('Code: LATE_CANCEL_NOT_PERMITTED');
    });
  });
});
