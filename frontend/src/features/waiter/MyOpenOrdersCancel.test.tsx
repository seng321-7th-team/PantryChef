import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import { createMockOrdersService } from '../../api/mock/mockOrdersService';
import { figmaSampleOrders } from '../../api/mock/sampleOrders';
import type { OrdersService } from '../../api/ordersService';
import type { Order, OrderStatus, OrderStatusUpdate, UserSummary } from '../../api/types';
import { MyOpenOrdersPanel } from './MyOpenOrdersPanel';

// Cancel from "My open orders" with the list from the in-memory mock and a scripted
// updateOrderStatus: each request waits until the test answers it. No API is called.

const NOON = new Date('2026-12-05T09:00:00Z');
const waiter: UserSummary = { id: '00000000-0000-4000-8000-00000000a11c', username: 'alice', fullName: 'Alice Waiter' };
const template = figmaSampleOrders(new Date('2026-12-05T00:00:00Z'))[0]!;

function order(orderNumber: number, status: OrderStatus): Order {
  return {
    ...template,
    id: `00000000-0000-4000-8000-${String(orderNumber).padStart(12, '0')}`,
    orderNumber,
    tableLabel: '4',
    status,
    createdBy: waiter,
    createdAt: `2026-12-05T08:${String(orderNumber % 60).padStart(2, '0')}:00Z`,
    updatedAt: '2026-12-05T08:00:00Z',
  };
}

interface Sent {
  orderId: string;
  update: OrderStatusUpdate;
  key: string;
  resolve: (order: Order) => void;
  reject: (error: unknown) => void;
}

function setup(orders: Order[], { canLateCancel = false } = {}) {
  const list = createMockOrdersService({ orders });
  const sent: Sent[] = [];
  const cancelService: Pick<OrdersService, 'updateOrderStatus'> = {
    updateOrderStatus: (orderId, update, key) => new Promise((resolve, reject) => sent.push({ orderId, update: { ...update }, key, resolve, reject })),
  };
  let n = 0;
  const user = userEvent.setup();
  render(
    <MyOpenOrdersPanel
      service={list}
      userId={waiter.id}
      options={{ now: () => NOON, pollIntervalMs: 3_600_000 }}
      cancel={{ service: cancelService, canLateCancel, createIdempotencyKey: () => `key-${++n}` }}
    />,
  );
  const listCalls = () => list.calls.list.length;
  return { list, sent, user, listCalls };
}

const problem = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  new ApiProblemError(status, { type: 'about:blank', title: code, status, code, ...extra });

async function settle(send: Sent, outcome: { order?: Order; error?: unknown }) {
  await act(async () => (outcome.error !== undefined ? send.reject(outcome.error) : send.resolve(outcome.order!)));
}

async function openCancel(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole('button', { name }));
  return screen.getByRole('dialog');
}

describe('MyOpenOrdersPanel cancel (#156)', () => {
  it('cancels a Pending order after the confirmation, disables the buttons while it runs, then announces it and reloads', async () => {
    const pending = order(42, 'PENDING');
    const { sent, user, listCalls } = setup([pending]);
    const dialog = await openCancel(user, 'Cancel order #42');
    expect(dialog).toHaveAccessibleName('Cancel order #42?');
    expect(dialog).toHaveTextContent('Reserved ingredients will be released.');
    expect(within(dialog).getByLabelText('Reason (optional)')).toHaveFocus();
    const loadsBefore = listCalls();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ orderId: pending.id, update: { status: 'CANCELLED' }, key: 'key-1' });
    expect(within(dialog).getByRole('button', { name: 'Cancelling…' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByRole('button', { name: 'Keep order' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel order #42', hidden: true })).toBeDisabled();
    // A second click while it runs sends nothing.
    await user.click(within(dialog).getByRole('button', { name: 'Cancelling…' }));
    expect(sent).toHaveLength(1);

    await settle(sent[0]!, { order: { ...pending, status: 'CANCELLED' } });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Order #42 cancelled.')).toBeInTheDocument();
    await waitFor(() => expect(listCalls()).toBeGreaterThan(loadsBefore));
  });

  it('sends an optional reason as entered, and checks its length first', async () => {
    const { sent, user } = setup([order(42, 'PENDING')]);
    const dialog = await openCancel(user, 'Cancel order #42');
    await user.type(within(dialog).getByLabelText('Reason (optional)'), 'ab');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(sent).toHaveLength(0);
    expect(within(dialog).getByLabelText('Reason (optional)')).toHaveAccessibleDescription(expect.stringContaining('3–500 characters'));

    await user.type(within(dialog).getByLabelText('Reason (optional)'), 'c changed mind');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(sent[0]!.update).toEqual({ status: 'CANCELLED', reason: 'abc changed mind' });
  });

  it('offers late cancel only with ORDER_LATE_CANCEL; otherwise asks for a manager', async () => {
    setup([order(41, 'PREPARING'), order(39, 'READY')]);
    expect(await screen.findAllByText('Ask a manager to cancel')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /cancel order #/i })).toBeNull();
  });

  it('asks for the reason before a late cancellation and sends it once', async () => {
    const { sent, user } = setup([order(41, 'PREPARING')], { canLateCancel: true });
    const dialog = await openCancel(user, 'Late cancel order #41');
    expect(dialog).toHaveAccessibleName('Late cancellation: order #41');
    expect(dialog).toHaveTextContent('Consumed ingredients will not be returned to stock.');

    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(sent).toHaveLength(0);
    expect(within(dialog).getByLabelText('Reason (required, 3–500 characters)')).toHaveAccessibleDescription(
      expect.stringContaining('Enter a reason (3–500 characters).'),
    );

    await user.type(within(dialog).getByLabelText('Reason (required, 3–500 characters)'), 'Customer left before the dish was served.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.update).toEqual({ status: 'CANCELLED', reason: 'Customer left before the dish was served.' });
  });

  it('shows Retry after no answer; Retry sends the same body with the same key', async () => {
    const pending = order(42, 'PENDING');
    const { sent, user } = setup([pending]);
    const dialog = await openCancel(user, 'Cancel order #42');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    await settle(sent[0]!, { error: new NetworkError() });

    expect(within(dialog).getByRole('alert')).toHaveTextContent("We couldn't confirm the cancellation.");
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(sent[1]).toMatchObject({ update: sent[0]!.update, key: sent[0]!.key });
    await settle(sent[1]!, { order: { ...pending, status: 'CANCELLED' } });
    expect(screen.getByText('Order #42 cancelled.')).toBeInTheDocument();
  });

  it('uses a new key when the body changes after an unclear answer', async () => {
    const { sent, user } = setup([order(42, 'PENDING')]);
    const dialog = await openCancel(user, 'Cancel order #42');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    await settle(sent[0]!, { error: problem(503, 'SERVICE_UNAVAILABLE') });

    await user.type(within(dialog).getByLabelText('Reason (optional)'), 'Changed mind');
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(sent[1]!.update).toEqual({ status: 'CANCELLED', reason: 'Changed mind' });
    expect(sent[1]!.key).not.toBe(sent[0]!.key);
  });

  it('turns into a late cancellation when the kitchen started the order meanwhile (422 CANCELLATION_REASON_REQUIRED), with a new key', async () => {
    const { sent, user, listCalls } = setup([order(42, 'PENDING')], { canLateCancel: true });
    const dialog = await openCancel(user, 'Cancel order #42');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    const loadsBefore = listCalls();
    await settle(sent[0]!, { error: problem(422, 'CANCELLATION_REASON_REQUIRED') });

    expect(dialog).toHaveAccessibleName('Late cancellation: order #42');
    const reason = within(dialog).getByLabelText('Reason (required, 3–500 characters)');
    expect(reason).toHaveFocus();
    expect(reason).toHaveAccessibleDescription(expect.stringContaining('a reason is required'));
    await waitFor(() => expect(listCalls()).toBeGreaterThan(loadsBefore));

    await user.type(reason, 'Guest left');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(sent[1]!.update).toEqual({ status: 'CANCELLED', reason: 'Guest left' });
    expect(sent[1]!.key).not.toBe(sent[0]!.key);
  });

  it.each([
    [409, 'INVALID_STATUS_TRANSITION', 'Order #42 could not be cancelled.'],
    [403, 'LATE_CANCEL_NOT_PERMITTED', "You can't cancel order #42 because the kitchen has already started it."],
    [404, 'RESOURCE_NOT_FOUND', 'Order #42 no longer exists.'],
  ])('closes the dialog on %i %s, says so in the panel and reloads the list', async (status, code, text) => {
    const { sent, user, listCalls } = setup([order(42, 'PENDING')]);
    const dialog = await openCancel(user, 'Cancel order #42');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    const loadsBefore = listCalls();
    await settle(sent[0]!, { error: problem(status, code) });

    expect(screen.queryByRole('dialog')).toBeNull();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(text);
    expect(alert).toHaveTextContent(`Code: ${code}`);
    await waitFor(() => expect(listCalls()).toBeGreaterThan(loadsBefore));
  });

  it('shows 403 FORBIDDEN and other answers in the dialog', async () => {
    const { sent, user } = setup([order(42, 'PENDING')]);
    const dialog = await openCancel(user, 'Cancel order #42');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    await settle(sent[0]!, { error: problem(403, 'FORBIDDEN', { detail: 'Not allowed.' }) });
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Not allowed.');
    expect(within(dialog).getByRole('button', { name: 'Cancel order' })).toHaveFocus();
  });

  it('uses a new key after 422 IDEMPOTENCY_KEY_REUSED', async () => {
    const { sent, user } = setup([order(42, 'PENDING')]);
    const dialog = await openCancel(user, 'Cancel order #42');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    await settle(sent[0]!, { error: problem(422, 'IDEMPOTENCY_KEY_REUSED') });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    expect(sent[1]!.key).not.toBe(sent[0]!.key);
  });

  it('keeps the order on Keep order, without a request, and does not close on Escape while it runs', async () => {
    const { sent, user } = setup([order(42, 'PENDING')]);
    let dialog = await openCancel(user, 'Cancel order #42');
    await user.click(within(dialog).getByRole('button', { name: 'Keep order' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Cancel order #42' })).toHaveFocus();

    dialog = await openCancel(user, 'Cancel order #42');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
  });

  it('offers no action without cancel support', async () => {
    const list = createMockOrdersService({ orders: [order(42, 'PENDING')] });
    render(<MyOpenOrdersPanel service={list} userId={waiter.id} options={{ now: () => NOON, pollIntervalMs: 3_600_000 }} />);
    const rows = await screen.findByRole('list', { name: 'My open orders' });
    expect(within(rows).queryByRole('button')).toBeNull();
    expect(within(rows).queryByText('Ask a manager to cancel')).toBeNull();
  });
  describe('review follow-up (#237)', () => {
    /** The panel's own Refresh, behind the open dialog (the jsdom stand-in doesn't make the page inert). */
    async function refreshList() {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Refresh', hidden: true }));
      });
    }

    it('F01: says a refresh was requested; if it fails, says so, marks the list out of date and offers Refresh', async () => {
      const { list, sent, user, listCalls } = setup([order(42, 'PENDING')]);
      const dialog = await openCancel(user, 'Cancel order #42');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      list.failNext('list', 'network');
      const loadsBefore = listCalls();
      await settle(sent[0]!, { error: problem(409, 'INVALID_STATUS_TRANSITION') });

      const alerts = () => screen.getAllByRole('alert');
      expect(alerts()[0]).toHaveTextContent('A refresh of the list was requested.');
      expect(alerts()[0]).not.toHaveTextContent('shows it as it is now');
      await waitFor(() => expect(screen.getByText("The list couldn't be refreshed.")).toBeInTheDocument());
      const failed = screen.getByText("The list couldn't be refreshed.").closest('[role="alert"]') as HTMLElement;
      expect(failed).toHaveTextContent('The orders below may be out of date.');
      // One warning, not two.
      expect(screen.queryByText("Couldn't refresh your orders.")).toBeNull();
      expect(listCalls()).toBeGreaterThan(loadsBefore);

      await user.click(within(failed).getByRole('button', { name: 'Refresh' }));
      await waitFor(() => expect(screen.queryByText("The list couldn't be refreshed.")).toBeNull());
    });

    it('F02: after an unclear answer the dialog says the cancellation may have been recorded and closes with Close, not Keep order', async () => {
      const { sent, user } = setup([order(42, 'PENDING')]);
      const dialog = await openCancel(user, 'Cancel order #42');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      await settle(sent[0]!, { error: problem(503, 'SERVICE_UNAVAILABLE') });

      expect(within(dialog).getByRole('alert')).toHaveTextContent('The cancellation may have been recorded.');
      expect(within(dialog).queryByRole('button', { name: 'Keep order' })).toBeNull();
      expect(within(dialog).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
      // Still Close after a definite rejection of the Retry: the first request may have gone through.
      await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
      await settle(sent[1]!, { error: problem(422, 'IDEMPOTENCY_KEY_REUSED') });
      expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    });

    it('F02: offers no new cancel for that order until a refresh succeeds; a failed refresh says so and offers Refresh', async () => {
      const { list, sent, user } = setup([order(42, 'PENDING'), order(43, 'PENDING')]);
      const dialog = await openCancel(user, 'Cancel order #42');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      list.failNext('list', 'network');
      await settle(sent[0]!, { error: new NetworkError() });
      await waitFor(() => expect(screen.getByText("The list couldn't be refreshed.")).toBeInTheDocument());

      await user.click(within(dialog).getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      const rows = screen.getByRole('list', { name: 'My open orders' });
      expect(within(rows).queryByRole('button', { name: 'Cancel order #42' })).toBeNull();
      expect(within(rows).getByText('Cancellation not confirmed')).toBeInTheDocument();
      // Other orders keep their action.
      expect(within(rows).getByRole('button', { name: 'Cancel order #43' })).toBeEnabled();
      const failed = screen.getByText("The list couldn't be refreshed.").closest('[role="alert"]') as HTMLElement;
      expect(failed).toHaveTextContent('Order #42 may already be cancelled; cancelling stays unavailable until the list is refreshed.');

      // A second failure keeps it blocked.
      list.failNext('list', 'server-error');
      await user.click(within(failed).getByRole('button', { name: 'Refresh' }));
      await waitFor(() => expect(within(failed).getByRole('button', { name: 'Refresh' })).toBeEnabled());
      expect(within(rows).queryByRole('button', { name: 'Cancel order #42' })).toBeNull();

      // A successful refresh shows the order as the server has it; here it is still Pending, so Cancel is back with a new key.
      await user.click(within(failed).getByRole('button', { name: 'Refresh' }));
      const again = await openCancel(user, 'Cancel order #42');
      expect(screen.queryByText("The list couldn't be refreshed.")).toBeNull();
      await user.click(within(again).getByRole('button', { name: 'Cancel order' }));
      expect(sent[1]!.key).not.toBe(sent[0]!.key);
    });

    it('F03: follows a status change in the list: late cancel text, reason required, no release line', async () => {
      const pending = order(42, 'PENDING');
      const { list, sent, user } = setup([pending], { canLateCancel: true });
      const dialog = await openCancel(user, 'Cancel order #42');
      expect(dialog).toHaveTextContent('Current status: Pending');

      await list.updateOrderStatus(pending.id, { status: 'PREPARING' }, 'kitchen-key');
      await refreshList();

      await waitFor(() => expect(dialog).toHaveAccessibleName('Late cancellation: order #42'));
      expect(dialog).toHaveTextContent('Current status: Preparing');
      expect(dialog).toHaveTextContent('The kitchen has started this order.');
      expect(dialog).toHaveTextContent('Consumed ingredients will not be returned to stock.');
      expect(dialog).not.toHaveTextContent('Reserved ingredients will be released.');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      expect(sent).toHaveLength(0);
      expect(within(dialog).getByLabelText('Reason (required, 3–500 characters)')).toHaveAccessibleDescription(
        expect.stringContaining('Enter a reason (3–500 characters).'),
      );
    });

    it('F03: without ORDER_LATE_CANCEL a status change offers no cancel and asks for a manager', async () => {
      const pending = order(42, 'PENDING');
      const { list, sent, user } = setup([pending]);
      const dialog = await openCancel(user, 'Cancel order #42');
      await list.updateOrderStatus(pending.id, { status: 'PREPARING' }, 'kitchen-key');
      await refreshList();

      await waitFor(() => expect(dialog).toHaveTextContent('You can no longer cancel it. Ask a manager to cancel it.'));
      expect(within(dialog).queryByRole('button', { name: 'Cancel order' })).toBeNull();
      expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
      expect(sent).toHaveLength(0);
    });

    it('F03: after 422 CANCELLATION_REASON_REQUIRED the status line and stock text match the late cancellation', async () => {
      const { sent, user } = setup([order(42, 'PENDING')], { canLateCancel: true });
      const dialog = await openCancel(user, 'Cancel order #42');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
      await settle(sent[0]!, { error: problem(422, 'CANCELLATION_REASON_REQUIRED') });

      // The mock list still says Pending; the dialog doesn't repeat that.
      expect(dialog).toHaveTextContent('Current status: started by the kitchen');
      expect(dialog).not.toHaveTextContent('Current status: Pending');
      expect(dialog).toHaveTextContent('Consumed ingredients will not be returned to stock.');
      expect(dialog).not.toHaveTextContent('Reserved ingredients will be released.');
    });
  });
});
