import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import { createMockOrdersService, type MockOrdersService } from '../../api/mock/mockOrdersService';
import { createMockMenuService } from '../../api/mock/mockMenuService';
import { figmaSampleOrders } from '../../api/mock/sampleOrders';
import { sampleMenuItems } from '../../api/mock/sampleScreens';
import type { MenuService } from '../../api/menuService';
import type { OrdersService } from '../../api/ordersService';
import type { Order, OrderCreate } from '../../api/types';
import { NewOrderPage } from './NewOrderPage';
import {
  createOrderSubmissionStore,
  type OrderSubmissionStore,
  type OrderSubmissionStoreOptions,
  type RetryTimers,
} from './orderSubmissionStore';
import { RETRY_WINDOW_MS, type AttemptStorage } from './unresolvedAttemptStorage';

// These tests drive the screen with the in-memory mock service. They show what the screen sends
// and how it reacts to each kind of answer; they are not API integration tests. Leaving the screen
// is simulated by unmounting it and rendering it again with the same submission store, as the app
// does when the route changes.

const menu = sampleMenuItems();
const id = (name: string) => menu.find((item) => item.name === name)!.id;

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
}

function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

/**
 * The mock service behind a gate: each createOrder waits until the test releases it, so the
 * screen can be checked while the request is in flight. `sent` records what reached the service.
 */
function controlledService(storeOptions: Pick<OrderSubmissionStoreOptions, 'now' | 'timers' | 'storage'> = {}) {
  const base: MockOrdersService = createMockOrdersService({ orders: [], menuItems: menu });
  const gates: Deferred[] = [];
  const sent: Array<{ body: OrderCreate; key: string }> = [];
  // Answers that end a request before it reaches the mock, such as a 403 from an expired role.
  const rejections: unknown[] = [];
  const service: OrdersService = {
    listOrders: (query, options) => base.listOrders(query, options),
    updateOrderStatus: (orderId, update, key, options) => base.updateOrderStatus(orderId, update, key, options),
    async createOrder(body, key, options): Promise<Order> {
      sent.push({ body: structuredClone(body), key });
      const gate = deferred();
      gates.push(gate);
      await gate.promise;
      if (rejections.length > 0) throw rejections.shift();
      return base.createOrder(body, key, options);
    },
  };
  /** Lets the oldest waiting request continue and waits until the screen has its answer. */
  async function answer() {
    const gate = gates.shift();
    if (!gate) throw new Error('no request is waiting');
    await act(async () => {
      gate.resolve();
      await new Promise((r) => setTimeout(r, 20));
    });
  }
  let n = 0;
  /** A new store on the same service, as after a page reload. */
  const load = () =>
    createOrderSubmissionStore(service, { createIdempotencyKey: () => `key-${++n}`, unloadTarget: null, ...storeOptions });
  const store = load();
  return { base, service, store, load, sent, answer, rejectNext: (error: unknown) => rejections.push(error) };
}

/**
 * Renders the screen and waits until its menu has loaded. `menuService` defaults to the mock menu
 * with the sample dishes.
 */
async function renderPage(store: OrderSubmissionStore, menuService: MenuService = createMockMenuService({ items: menu })) {
  const user = userEvent.setup();
  const view = render(<NewOrderPage mode="mock" submissions={store} menuService={menuService} />);
  await screen.findByRole('list', { name: 'Menu' });
  const order = () => screen.getByRole('complementary', { name: 'Current order' });
  return {
    user,
    view,
    order,
    table: () => within(order()).getByRole('textbox', { name: /Table/ }),
    sendButton: () => within(order()).queryByRole('button', { name: /^(Send to kitchen|Sending…)$/ }),
  };
}

const defaultBody: OrderCreate = {
  tableLabel: '4',
  items: [
    { menuItemId: id('Menemen'), quantity: 1 },
    { menuItemId: id('Shepherd Salad'), quantity: 1 },
  ],
};

describe('NewOrderPage, Send to kitchen', () => {
  it('sends the draft once, locks it while sending and shows the order number', async () => {
    const { store, sent, answer } = controlledService();
    const { user, order, table, sendButton } = await renderPage(store);

    await user.clear(table());
    await user.type(table(), ' T12 ');
    // Two clicks in the same tick, before React re-renders the disabled button.
    act(() => {
      sendButton()!.click();
      sendButton()!.click();
    });

    expect(sent).toEqual([{ body: { ...defaultBody, tableLabel: 'T12' }, key: 'key-1' }]);
    expect(sendButton()).toHaveAccessibleName('Sending…');
    expect(sendButton()).toBeDisabled();
    expect(table()).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Add Menemen' })).toBeDisabled();
    expect(within(order()).getByRole('button', { name: 'Remove one Menemen' })).toBeDisabled();

    await answer();
    expect(within(order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
    expect(within(order()).getByText('Add dishes from the menu.')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it('leaves out an empty table and blocks a table label over 20 characters', async () => {
    const { store, sent, answer } = controlledService();
    const { user, table, sendButton } = await renderPage(store);

    await user.clear(table());
    await user.type(table(), 'x'.repeat(21));
    expect(screen.getByText('Use at most 20 characters for the table.')).toBeInTheDocument();
    expect(table()).toHaveAttribute('aria-invalid', 'true');
    expect(sendButton()).toBeDisabled();

    await user.clear(table());
    await user.click(sendButton()!);
    expect(sent[0]!.body).toEqual({ items: defaultBody.items });
    await answer();
  });

  it('keeps the draft after a stock rejection, shows the shortage and sends the changed draft with a new key', async () => {
    const { base, store, sent, answer } = controlledService();
    const { user, order, sendButton } = await renderPage(store);
    base.failNextCreate('insufficient-stock');

    await user.click(sendButton()!);
    await answer();

    const alert = within(order()).getByRole('alert');
    expect(alert).toHaveTextContent('Order not sent: not enough stock');
    expect(alert).toHaveTextContent('Minced beef: needs 600 g, only 500 g available.');
    expect(alert).toHaveTextContent('Code: INSUFFICIENT_STOCK');
    expect(within(order()).queryByRole('status')).toBeNull();
    expect(base.snapshot()).toHaveLength(0);
    // The draft is kept and can be changed.
    expect(within(order()).getByText('Menemen')).toBeInTheDocument();
    await user.click(within(order()).getByRole('button', { name: 'Remove one Shepherd Salad' }));
    expect(within(order()).queryByRole('alert')).toBeNull();

    await user.click(sendButton()!);
    expect(sent.map((s) => s.key)).toEqual(['key-1', 'key-2']);
    expect(sent[1]!.body.items).toEqual([{ menuItemId: id('Menemen'), quantity: 1 }]);
    await answer();
    expect(within(order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
  });

  it('shows MENU_ITEM_UNAVAILABLE without claiming success and keeps the draft editable', async () => {
    const { base, store, answer } = controlledService();
    const { user, order, sendButton } = await renderPage(store);
    base.failNextCreate('menu-item-unavailable');

    await user.click(sendButton()!);
    await answer();

    expect(within(order()).getByRole('alert')).toHaveTextContent("Order not sent: a dish can't be ordered");
    expect(within(order()).queryByRole('status')).toBeNull();
    expect(sendButton()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Add Menemen' })).toBeEnabled();
  });

  it.each(['network-after-apply', 'unreadable-after-apply', 'server-error', 'service-unavailable', 'network'] as const)(
    'locks the draft after an unclear result (%s) and retries only on request, with the same body and key',
    async (fault) => {
      const { base, store, sent, answer } = controlledService();
      const { user, order, table, sendButton } = await renderPage(store);
      base.failNextCreate(fault);

      await user.click(sendButton()!);
      await answer();

      const alert = within(order()).getByRole('alert');
      expect(alert).toHaveTextContent("We couldn't confirm the order.");
      expect(alert).toHaveTextContent('It may already be in the kitchen.');
      // Retry repeats the request, but isn't promised to be free of duplicates.
      expect(alert).toHaveTextContent('Retry sends exactly the same order again.');
      expect(alert).toHaveTextContent('a second order is possible');
      expect(alert).not.toHaveTextContent(/safe|doesn't create it twice/i);
      expect(sendButton()).toBeNull();
      expect(table()).toHaveAttribute('readonly');
      expect(screen.getByRole('button', { name: 'Add Lentil Soup' })).toBeDisabled();
      expect(within(order()).getByRole('button', { name: 'Add one Menemen' })).toBeDisabled();

      // Nothing is sent again by itself.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(sent).toHaveLength(1);

      const retry = within(order()).getByRole('button', { name: 'Retry' });
      act(() => {
        retry.click();
        retry.click();
      });
      expect(sent).toHaveLength(2);
      expect(sent[1]).toEqual(sent[0]);
      expect(sent[1]!.key).toBe('key-1');

      await answer();
      expect(within(order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
      expect(base.snapshot()).toHaveLength(1);
    },
  );

  it('keeps the order locked when a Retry is rejected, and settles it with a later Retry', async () => {
    const { base, store, sent, answer, rejectNext } = controlledService();
    const { user, order, table, sendButton } = await renderPage(store);
    base.failNextCreate('network-after-apply');
    await user.click(sendButton()!);
    await answer();

    rejectNext(new ApiProblemError(403, { type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN' }));
    await user.click(within(order()).getByRole('button', { name: 'Retry' }));
    await answer();

    const alert = within(order()).getByRole('alert');
    expect(alert).toHaveTextContent("We still couldn't confirm the order.");
    expect(alert).toHaveTextContent('Retry was rejected (403 FORBIDDEN)');
    expect(alert).not.toHaveTextContent('Order not sent');
    expect(sendButton()).toBeNull();
    expect(table()).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Add Lentil Soup' })).toBeDisabled();
    expect(within(order()).getByRole('button', { name: 'Retry' })).toHaveFocus();

    await user.click(within(order()).getByRole('button', { name: 'Start a new order…' }));
    expect(within(order()).getByRole('group', { name: 'Start a new order' })).toHaveTextContent('This may create a duplicate order.');
    await user.click(within(order()).getByRole('button', { name: 'Back' }));

    await user.click(within(order()).getByRole('button', { name: 'Retry' }));
    await answer();
    expect(within(order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
    expect(base.snapshot()).toHaveLength(1);
    expect(sent.map((s) => s.key)).toEqual(['key-1', 'key-1', 'key-1']);
    expect(sent[1]!.body).toEqual(sent[0]!.body);
    expect(sent[2]!.body).toEqual(sent[0]!.body);
  });

  it('starts a new attempt only after the duplicate warning is confirmed, and then uses a new key', async () => {
    const { base, store, sent, answer } = controlledService();
    const { user, order, sendButton } = await renderPage(store);
    base.failNextCreate('network-after-apply');

    await user.click(sendButton()!);
    await answer();

    await user.click(within(order()).getByRole('button', { name: 'Start a new order…' }));
    const confirm = within(order()).getByRole('group', { name: 'Start a new order' });
    expect(confirm).toHaveTextContent('This may create a duplicate order.');
    expect(confirm).toHaveTextContent('Retry sends the first order again instead.');
    expect(confirm).not.toHaveTextContent(/safe/i);
    await user.click(within(confirm).getByRole('button', { name: 'Back' }));
    expect(within(order()).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(sendButton()).toBeNull();

    await user.click(within(order()).getByRole('button', { name: 'Start a new order…' }));
    await user.click(within(order()).getByRole('button', { name: 'Start a new order' }));
    expect(sent).toHaveLength(1);
    expect(within(order()).getByRole('note')).toHaveTextContent("An earlier send of an order wasn't confirmed.");
    expect(screen.getByRole('button', { name: 'Add Lentil Soup' })).toBeEnabled();

    await user.click(sendButton()!);
    expect(sent.map((s) => s.key)).toEqual(['key-1', 'key-2']);
    await answer();
    // Both attempts reached the mock: this is the duplicate the warning was about.
    expect(base.snapshot()).toHaveLength(2);
    expect(within(order()).getByRole('status')).toHaveTextContent("An earlier send wasn't confirmed.");
    expect(within(order()).queryByRole('note')).toBeNull();
  });

  it('opens the closed panel, shows the state in the order bar and focuses Retry after an unclear result', async () => {
    const { base, store, answer } = controlledService();
    const { user, order, sendButton } = await renderPage(store);
    const toggle = () => within(order()).getByRole('button', { name: /^(Show|Hide) order/ });
    base.failNextCreate('network');

    await user.click(toggle());
    await user.click(sendButton()!);
    // The waiter closes the panel while the request runs.
    await user.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(within(order()).getByText('Sending…', { selector: '.order-summary__state' })).toBeInTheDocument();

    await answer();
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(within(order()).getByText('Not confirmed', { selector: '.order-summary__state' })).toBeInTheDocument();
    expect(within(order()).getByRole('button', { name: 'Retry' })).toHaveFocus();
  });

  it.each([
    ['sent', null, 'status'],
    ['rejected', 'insufficient-stock', 'alert'],
  ] as const)('opens the panel and focuses the message when the order is %s', async (_kind, fault, role) => {
    const { base, store, answer } = controlledService();
    const { user, order, sendButton } = await renderPage(store);
    if (fault) base.failNextCreate(fault);

    await user.click(sendButton()!);
    await answer();
    expect(within(order()).getByRole('button', { name: /^Hide order/ })).toHaveAttribute('aria-expanded', 'true');
    expect(within(order()).getByRole(role)).toHaveFocus();
  });

  it('moves focus to Back when the duplicate warning opens and to Retry when it closes', async () => {
    const { base, store, answer } = controlledService();
    const { user, order, sendButton } = await renderPage(store);
    base.failNextCreate('network');
    await user.click(sendButton()!);
    await answer();

    await user.click(within(order()).getByRole('button', { name: 'Start a new order…' }));
    expect(within(order()).getByRole('button', { name: 'Back' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(within(order()).getByRole('button', { name: 'Retry' })).toHaveFocus();
  });

  it('does not take focus from an element the waiter moved to outside the order', async () => {
    const { base, store, answer } = controlledService();
    const { user, sendButton } = await renderPage(store);
    const elsewhere = document.createElement('button');
    elsewhere.textContent = 'Elsewhere';
    document.body.append(elsewhere);
    base.failNextCreate('network');

    await user.click(sendButton()!);
    elsewhere.focus();
    await answer();
    expect(elsewhere).toHaveFocus();
    elsewhere.remove();
  });
});

describe('NewOrderPage, leaving the screen during a send', () => {
  it('shows the locked draft that was sent, not the sample draft, and retries it with the same body and key', async () => {
    const { base, store, sent, answer } = controlledService();
    const first = await renderPage(store);
    base.failNextCreate('network-after-apply');

    await first.user.click(screen.getByRole('button', { name: 'Add Lentil Soup' }));
    await first.user.clear(first.table());
    await first.user.type(first.table(), 'T9');
    await first.user.click(first.sendButton()!);
    await answer();
    first.view.unmount();

    const again = await renderPage(store);
    expect(again.table()).toHaveValue('T9');
    expect(again.table()).toHaveAttribute('readonly');
    expect(within(again.order()).getByText('Lentil Soup')).toBeInTheDocument();
    expect(again.sendButton()).toBeNull();
    expect(within(again.order()).getByRole('alert')).toHaveTextContent("We couldn't confirm the order.");
    expect(within(again.order()).getByRole('button', { name: /^Hide order/ })).toHaveAttribute('aria-expanded', 'true');

    await again.user.click(within(again.order()).getByRole('button', { name: 'Retry' }));
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[0]!.body).toEqual({
      tableLabel: 'T9',
      items: [...defaultBody.items.slice(0, 1), { menuItemId: id('Lentil Soup'), quantity: 1 }, defaultBody.items[1]],
    });
    await answer();
    expect(within(again.order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
    expect(base.snapshot()).toHaveLength(1);
  });

  it('shows a success that arrived while the screen was closed', async () => {
    const { store, answer } = controlledService();
    const first = await renderPage(store);
    await first.user.click(first.sendButton()!);
    first.view.unmount();

    await answer();
    const again = await renderPage(store);
    expect(within(again.order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
    expect(within(again.order()).getByText('Add dishes from the menu.')).toBeInTheDocument();
    expect(within(again.order()).getByText(/Sent as #1/)).toBeInTheDocument();
  });

  it('shows a rejection that arrived while the screen was closed, with the rejected draft editable', async () => {
    const { base, store, answer } = controlledService();
    const first = await renderPage(store);
    base.failNextCreate('insufficient-stock');
    await first.user.click(screen.getByRole('button', { name: 'Add Rice Pudding' }));
    await first.user.click(first.sendButton()!);
    first.view.unmount();

    await answer();
    const again = await renderPage(store);
    expect(within(again.order()).getByRole('alert')).toHaveTextContent('Order not sent: not enough stock');
    expect(within(again.order()).getByText('Rice Pudding')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Menemen' })).toBeEnabled();
  });

  it('still shows the request as running when the screen is opened again before the answer', async () => {
    const { store, sent, answer } = controlledService();
    const first = await renderPage(store);
    await first.user.click(first.sendButton()!);
    first.view.unmount();

    const again = await renderPage(store);
    expect(again.sendButton()).toHaveAccessibleName('Sending…');
    expect(again.sendButton()).toBeDisabled();
    expect(again.table()).toHaveAttribute('readonly');
    expect(sent).toHaveLength(1);
    await answer();
    expect(within(again.order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
  });

  it('keeps the duplicate warning after the waiter started a new attempt and left', async () => {
    const { base, store, answer } = controlledService();
    const first = await renderPage(store);
    base.failNextCreate('network');
    await first.user.click(first.sendButton()!);
    await answer();
    await first.user.click(within(first.order()).getByRole('button', { name: 'Start a new order…' }));
    await first.user.click(within(first.order()).getByRole('button', { name: 'Start a new order' }));
    first.view.unmount();

    const again = await renderPage(store);
    expect(within(again.order()).getByRole('note')).toHaveTextContent("An earlier send of an order wasn't confirmed.");
  });

  it('drops the attempt on clear(), and a late answer from before does not bring it back', async () => {
    const { store, sent, answer } = controlledService();
    const first = await renderPage(store);
    await first.user.click(first.sendButton()!);
    first.view.unmount();

    act(() => store.clear());
    await answer();
    const again = await renderPage(store);
    expect(within(again.order()).queryByRole('status')).toBeNull();
    expect(again.sendButton()).toHaveAccessibleName('Send to kitchen');
    expect(again.sendButton()).toBeEnabled();
    expect(sent).toHaveLength(1);
  });
});

describe('NewOrderPage, retry window and recovery (#156)', () => {
  // A controlled clock and timers, and an in-memory stand-in for sessionStorage.
  function controlledTime() {
    let time = Date.UTC(2026, 11, 6, 12, 0, 0);
    const pending: Array<{ at: number; callback: () => void; handle: number }> = [];
    let handles = 0;
    const timers: RetryTimers = {
      setTimeout(callback, ms) {
        pending.push({ at: time + ms, callback, handle: ++handles });
        return handles;
      },
      clearTimeout(handle) {
        const index = pending.findIndex((entry) => entry.handle === handle);
        if (index >= 0) pending.splice(index, 1);
      },
    };
    const start = time;
    function advance(ms: number) {
      act(() => {
        time += ms;
        for (const entry of pending.filter((e) => e.at <= time)) {
          pending.splice(pending.indexOf(entry), 1);
          entry.callback();
        }
      });
    }
    const entries = new Map<string, string>();
    const storage: AttemptStorage = {
      getItem: (name) => entries.get(name) ?? null,
      setItem: (name, value) => void entries.set(name, value),
      removeItem: (name) => void entries.delete(name),
    };
    return { now: () => time, timers, storage, advance, start };
  }

  const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  it('shows until when Retry is possible, then replaces it with a check-your-orders message and keeps the duplicate warning', async () => {
    const time = controlledTime();
    const { base, store, sent, answer } = controlledService(time);
    const { user, order, sendButton } = await renderPage(store);
    base.failNextCreate('network-after-apply');
    await user.click(sendButton()!);
    await answer();

    const alert = within(order()).getByRole('alert');
    expect(alert).toHaveTextContent(`You can retry until ${clock(time.start + RETRY_WINDOW_MS)}.`);
    expect(within(order()).getByRole('button', { name: 'Retry' })).toHaveFocus();

    time.advance(RETRY_WINDOW_MS);
    expect(within(order()).queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(alert).toHaveTextContent("It's too late to send this order again.");
    expect(alert).toHaveTextContent('It may still have reached the kitchen: check your open orders before you take it again.');
    expect(within(alert).getByRole('link', { name: 'Open Orders' })).toHaveAttribute('href', '#/waiter/orders');
    expect(alert).not.toHaveTextContent(/was not created|wasn't created|not in the kitchen/i);
    expect(sendButton()).toBeNull();
    const startNew = within(order()).getByRole('button', { name: 'Start a new order…' });
    expect(startNew).toHaveFocus();

    await user.click(startNew);
    expect(within(order()).getByRole('group', { name: 'Start a new order' })).toHaveTextContent('This may create a duplicate order.');
    await user.click(within(order()).getByRole('button', { name: 'Start a new order' }));
    expect(sendButton()).toBeEnabled();
    expect(sent).toHaveLength(1);
  });

  it('shows the same locked order after a reload for the same user, and Retry sends the stored body and key', async () => {
    const time = controlledTime();
    const { base, store, load, sent, answer } = controlledService(time);
    act(() => store.setUser('u-ayse'));
    const first = await renderPage(store);
    base.failNextCreate('network-after-apply');
    await first.user.click(screen.getByRole('button', { name: 'Add Lentil Soup' }));
    await first.user.click(first.sendButton()!);
    await answer();
    first.view.unmount();

    time.advance(4 * 60_000);
    const reloaded = load();
    act(() => reloaded.setUser('u-ayse'));
    const again = await renderPage(reloaded);
    expect(again.table()).toHaveAttribute('readonly');
    expect(within(again.order()).getByText('Lentil Soup')).toBeInTheDocument();
    const alert = within(again.order()).getByRole('alert');
    expect(alert).toHaveTextContent('This order was sent, but its result is not known');
    expect(alert).toHaveTextContent(`You can retry until ${clock(time.start + RETRY_WINDOW_MS)}.`);

    await again.user.click(within(again.order()).getByRole('button', { name: 'Retry' }));
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    await answer();
    expect(within(again.order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
    expect(base.snapshot()).toHaveLength(1);
  });
});

describe('NewOrderPage in http mode', () => {
  it('shows no menu and sends nothing in http mode', () => {
    const createOrder = vi.fn<OrdersService['createOrder']>();
    const service: OrdersService = {
      listOrders: vi.fn<OrdersService['listOrders']>(),
      updateOrderStatus: vi.fn<OrdersService['updateOrderStatus']>(),
      createOrder,
    };
    render(<NewOrderPage mode="http" submissions={createOrderSubmissionStore(service, { unloadTarget: null })} menuService={null} />);

    expect(screen.getByText('This screen is not connected to the API yet.')).toBeInTheDocument();
    expect(screen.getByText(/menu with available portions \(GET \/menu-items\)/)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Menu' })).toBeNull();
    expect(screen.queryByText('Menemen')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send to kitchen' })).toBeNull();
    expect(createOrder).not.toHaveBeenCalled();
  });
});

describe('NewOrderPage, menu from the menu service (#156)', () => {
  const pageOf = (items: typeof menu, number: number, totalItems: number) => ({
    items,
    page: { number, size: 100, totalItems, totalPages: Math.ceil(totalItems / 100) },
  });

  it('shows a loading state, then the menu of GET /menu-items?active=true', async () => {
    const service = createMockMenuService({ items: menu, latencyMs: 30 });
    const { store } = controlledService();
    render(<NewOrderPage mode="mock" submissions={store} menuService={service} />);
    expect(screen.getByText('Loading the menu…')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Menu' })).toBeNull();

    const list = await screen.findByRole('list', { name: 'Menu' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(menu.length);
    expect(service.calls).toEqual([{ page: 1, size: 100, active: true }]);
  });

  it('shows an out-of-stock dish but does not let it be added', async () => {
    const { store } = controlledService();
    await renderPage(store);
    const card = screen.getByRole('heading', { name: 'Grilled Chicken' }).closest('li')!;
    expect(card).toHaveTextContent('Out of stock');
    expect(within(card).getByRole('button', { name: 'Unavailable' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Add Grilled Chicken' })).toBeNull();
  });

  it('shows an error with Retry when the menu cannot be loaded, and loads it on Retry', async () => {
    const service = createMockMenuService({ items: menu });
    service.failNext('network');
    const { store } = controlledService();
    const user = userEvent.setup();
    render(<NewOrderPage mode="mock" submissions={store} menuService={service} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("The menu couldn't be loaded.");
    expect(screen.getByRole('button', { name: 'Send to kitchen' })).toBeDisabled();

    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('list', { name: 'Menu' })).toBeInTheDocument();
  });

  it('says so when the menu kept changing while it loaded', async () => {
    let calls = 0;
    // Every second page reports one more dish, so each pass sees the menu change.
    const changing: MenuService = {
      listMenuItems: async (query) => {
        calls += 1;
        const total = 150 + (calls % 2 === 0 ? 1 : 0);
        const items = Array.from({ length: query.page === 1 ? 100 : total - 100 }, (_, i) => ({
          ...menu[0]!,
          id: `00000000-0000-4000-8000-${String((query.page! - 1) * 100 + i).padStart(12, '0')}`,
        }));
        return pageOf(items, query.page!, total);
      },
    };
    const { store } = controlledService();
    render(<NewOrderPage mode="mock" submissions={store} menuService={changing} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The menu changed while it was loading. Try again.');
  });

  it('shows an empty menu with nothing to send', async () => {
    const { store } = controlledService();
    render(<NewOrderPage mode="mock" submissions={store} menuService={createMockMenuService({ items: [] })} />);
    expect(await screen.findByText('No dishes on the menu right now.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send to kitchen' })).toBeDisabled();
  });

  it('in http mode starts with an empty draft and no sample data, and sends what the waiter adds', async () => {
    const { store, sent } = controlledService();
    const user = userEvent.setup();
    render(<NewOrderPage mode="http" submissions={store} menuService={createMockMenuService({ items: menu })} />);
    await screen.findByRole('list', { name: 'Menu' });
    expect(screen.queryByText(/Sample data/)).toBeNull();
    expect(screen.getByText("Your open orders aren't loaded from the API yet.")).toBeInTheDocument();
    expect(screen.queryByText('#1038')).toBeNull();
    const order = screen.getByRole('complementary', { name: 'Current order' });
    expect(within(order).getByText('Add dishes from the menu.')).toBeInTheDocument();
    expect(within(order).getByRole('textbox', { name: /Table/ })).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Add Lentil Soup' }));
    await user.click(within(order).getByRole('button', { name: 'Send to kitchen' }));
    expect(sent).toEqual([{ body: { items: [{ menuItemId: id('Lentil Soup'), quantity: 1 }] }, key: 'key-1' }]);
  });
});

describe('NewOrderPage, a sent dish that has left the menu', () => {
  it('still shows every line of the locked order, and Retry sends the same body', async () => {
    const { base, store, sent, answer } = controlledService();
    const first = await renderPage(store);
    base.failNextCreate('network-after-apply');
    await first.user.click(screen.getByRole('button', { name: 'Add Lentil Soup' }));
    await first.user.click(first.sendButton()!);
    await answer();
    first.view.unmount();

    // Lentil Soup was archived meanwhile: the new menu doesn't have it.
    const without = createMockMenuService({ items: menu.filter((item) => item.name !== 'Lentil Soup') });
    const again = await renderPage(store, without);
    const rows = within(again.order()).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Menemen'),
      expect.stringContaining('No longer on the menu'),
      expect.stringContaining('Shepherd Salad'),
    ]);
    expect(rows[1]).toHaveTextContent('1');
    expect(within(rows[1]!).getByRole('button', { name: 'Add one No longer on the menu' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Add Lentil Soup' })).toBeNull();

    await again.user.click(within(again.order()).getByRole('button', { name: 'Retry' }));
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[1]!.body.items.map((line) => line.menuItemId)).toContain(id('Lentil Soup'));
  });

  it('shows the locked lines while the menu is still loading', async () => {
    const { base, store, answer } = controlledService();
    const first = await renderPage(store);
    base.failNextCreate('network-after-apply');
    await first.user.click(first.sendButton()!);
    await answer();
    first.view.unmount();

    const hanging: MenuService = { listMenuItems: () => new Promise(() => undefined) };
    render(<NewOrderPage mode="mock" submissions={store} menuService={hanging} />);
    expect(screen.getByText('Loading the menu…')).toBeInTheDocument();
    const order = screen.getByRole('complementary', { name: 'Current order' });
    expect(within(order).getAllByRole('listitem')).toHaveLength(defaultBody.items.length);
    expect(within(order).getAllByText('Loading the dish name…')).toHaveLength(defaultBody.items.length);
    expect(within(order).getByRole('alert')).toHaveTextContent("We couldn't confirm the order.");
  });
});

describe('NewOrderPage, an editable draft after the menu changed (#156)', () => {
  /**
   * Sends the sample draft plus `extra` (one click each) and leaves the result unclear, then opens
   * the screen again with `nextMenu`, as after a menu change, and starts a new attempt from it.
   */
  async function newAttemptWithMenu(extra: string[], nextMenu: typeof menu) {
    const { base, store, sent, answer } = controlledService();
    const first = await renderPage(store);
    base.failNextCreate('network-after-apply');
    for (const name of extra) await first.user.click(screen.getByRole('button', { name: `Add ${name}` }));
    await first.user.click(first.sendButton()!);
    await answer();
    first.view.unmount();

    const again = await renderPage(store, createMockMenuService({ items: nextMenu }));
    // Locked: every sent line is still listed, so there is no note yet.
    expect(within(again.order()).queryByText(/won't be sent/)).toBeNull();
    await again.user.click(within(again.order()).getByRole('button', { name: 'Start a new order…' }));
    await again.user.click(within(again.order()).getByRole('button', { name: 'Start a new order' }));
    return { ...again, sent };
  }

  it('keeps Add disabled when the menu now has fewer portions than the draft holds', async () => {
    // Köfte Plate has 2 portions; the draft keeps 2 after the menu drops to 1.
    const fewer = menu.map((item) => (item.name === 'Köfte Plate' ? { ...item, availablePortions: 1 } : item));
    const { order } = await newAttemptWithMenu(['Köfte Plate', 'Köfte Plate'], fewer);

    const row = within(order()).getAllByRole('listitem').find((li) => li.textContent?.includes('Köfte Plate'))!;
    expect(row).toHaveTextContent('2');
    expect(screen.getByRole('button', { name: 'Add Köfte Plate' })).toBeDisabled();
    expect(within(row).getByRole('button', { name: 'Add one Köfte Plate' })).toBeDisabled();
    // Removing one is still possible.
    expect(within(row).getByRole('button', { name: 'Remove one Köfte Plate' })).toBeEnabled();
  });

  it('says that one dish is no longer on the menu and sends the rest as before', async () => {
    const { order, user, sendButton, sent } = await newAttemptWithMenu(
      ['Lentil Soup'],
      menu.filter((item) => item.name !== 'Lentil Soup'),
    );
    expect(within(order()).getByText("1 dish is no longer on the menu and won't be sent.")).toBeInTheDocument();

    await user.click(sendButton()!);
    expect(sent[1]!.body.items.map((line) => line.menuItemId)).toEqual([id('Menemen'), id('Shepherd Salad')]);
  });

  it('counts several dishes that left the menu', async () => {
    const { order } = await newAttemptWithMenu(
      ['Lentil Soup'],
      menu.filter((item) => item.name !== 'Lentil Soup' && item.name !== 'Menemen'),
    );
    expect(within(order()).getByText("2 dishes are no longer on the menu and won't be sent.")).toBeInTheDocument();
  });

  it('shows no note when every dish of the draft is still on the menu', async () => {
    const { order } = await newAttemptWithMenu(['Lentil Soup'], menu);
    expect(within(order()).getAllByRole('listitem')).toHaveLength(3);
    expect(within(order()).queryByText(/no longer on the menu and won't be sent/)).toBeNull();
  });
});

describe('NewOrderPage, My open orders (#156)', () => {
  const WAITER = { id: '00000000-0000-4000-8000-000000000201', username: 'waiter01', fullName: 'Demo Waiter' };
  const OTHER = { id: '00000000-0000-4000-8000-000000000202', username: 'waiter02', fullName: 'Other Waiter' };
  const myOrdersList = () => screen.getByRole('list', { name: 'My open orders' });

  it("in http mode shows the signed-in waiter's orders from GET /orders with createdBy", async () => {
    const [first, second] = figmaSampleOrders();
    const orders = createMockOrdersService({
      orders: [
        { ...first!, status: 'PENDING', createdBy: WAITER },
        { ...second!, status: 'PENDING', createdBy: OTHER },
      ],
    });
    const { store } = controlledService();
    render(
      <NewOrderPage
        mode="http"
        submissions={store}
        menuService={createMockMenuService({ items: menu })}
        myOrders={{ service: orders, userId: WAITER.id }}
      />,
    );
    await screen.findByRole('list', { name: 'Menu' });
    await within(await screen.findByRole('list', { name: 'My open orders' })).findByText(`#${first!.orderNumber}`);

    expect(within(myOrdersList()).queryByText(`#${second!.orderNumber}`)).toBeNull();
    expect(orders.calls.list.map((query) => query.createdBy)).toEqual([WAITER.id, WAITER.id]);
    expect(screen.queryByText("Your open orders aren't loaded from the API yet.")).toBeNull();
    expect(screen.getByRole('note')).toHaveTextContent('Cancel is not connected in this build.');
    expect(screen.getByRole('note')).not.toHaveTextContent('My open orders');
  });

  it('in mock mode shows the Figma sample rows without Cancel', async () => {
    const { store } = controlledService();
    await renderPage(store);
    const rows = within(myOrdersList()).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('strong')?.textContent)).toEqual(['#1042', '#1041']);
    expect(rows[0]).toHaveTextContent('Table 7');
    expect(rows[0]).toHaveTextContent('2× Lentil Soup');
    expect(rows[0]).toHaveTextContent('Pending');
    expect(rows[1]).toHaveTextContent('Preparing');
    expect(within(myOrdersList()).queryByRole('button')).toBeNull();
    expect(screen.queryByText(/Ask a manager to cancel/)).toBeNull();
    expect(screen.getByText(/Sample data \(Figma, 20 Nov 2026\)/)).toHaveTextContent('Cancel is not connected in this build.');
  });
});

describe('NewOrderPage, cancel in My open orders (#156)', () => {
  it('in http mode with cancel support shows the Cancel action and no "not connected" note; mock mode keeps the sample rows without it', async () => {
    const [first] = figmaSampleOrders();
    const waiterId = '00000000-0000-4000-8000-000000000201';
    const orders = createMockOrdersService({
      orders: [{ ...first!, status: 'PENDING', createdBy: { id: waiterId, username: 'waiter01', fullName: 'Demo Waiter' } }],
    });
    const { store } = controlledService();
    const view = render(
      <NewOrderPage
        mode="http"
        submissions={store}
        menuService={createMockMenuService({ items: menu })}
        myOrders={{ service: orders, userId: waiterId, cancel: { service: orders, canLateCancel: false } }}
      />,
    );
    expect(await screen.findByRole('button', { name: `Cancel order #${first!.orderNumber}` })).toBeInTheDocument();
    expect(screen.queryByText('Cancel is not connected in this build.')).toBeNull();
    view.unmount();

    const mock = controlledService();
    await renderPage(mock.store);
    expect(within(screen.getByRole('list', { name: 'My open orders' })).queryByRole('button')).toBeNull();
    expect(screen.getByText(/Sample data \(Figma, 20 Nov 2026\)/)).toHaveTextContent('Cancel is not connected in this build.');
  });
});

describe('NewOrderPage, menu after an answer (F11) and the Retry unlock', () => {
  /** The mock menu with portions the test can change between two reads. */
  function changingMenu() {
    const base = createMockMenuService({ items: menu });
    const portions = new Map<string, number>();
    const service: MenuService = {
      listMenuItems: async (query, options) => {
        const page = await base.listMenuItems(query, options);
        return { ...page, items: page.items.map((item) => ({ ...item, availablePortions: portions.get(item.id) ?? item.availablePortions })) };
      },
    };
    return { base, service, setPortions: (name: string, count: number) => void portions.set(id(name), count) };
  }

  it.each([
    ['succeeds', null],
    ['is rejected because the status changed', new ApiProblemError(409, { type: 'about:blank', title: 'Conflict', status: 409, code: 'INVALID_STATUS_TRANSITION' })],
    ['gets no clear answer', new NetworkError()],
  ])('reads the menu again when a cancel from My open orders %s', async (_name, failure) => {
    const waiter = { id: '00000000-0000-4000-8000-000000000201', username: 'waiter01', fullName: 'Demo Waiter' };
    const [first] = figmaSampleOrders();
    const orders = createMockOrdersService({ orders: [{ ...first!, status: 'PENDING', createdBy: waiter }] });
    const cancel = {
      canLateCancel: false,
      service: {
        updateOrderStatus: async () => {
          if (failure) throw failure;
          return { ...first!, status: 'CANCELLED' as const };
        },
      },
    };
    const { base, service } = changingMenu();
    const user = userEvent.setup();
    render(
      <NewOrderPage
        mode="http"
        submissions={controlledService().store}
        menuService={service}
        myOrders={{ service: orders, userId: waiter.id, cancel }}
      />,
    );
    await screen.findByRole('list', { name: 'Menu' });
    await user.click(await screen.findByRole('button', { name: `Cancel order #${first!.orderNumber}` }));
    const reads = base.calls.length;

    await user.click(screen.getByRole('button', { name: 'Cancel order' }));

    await waitFor(() => expect(base.calls.length).toBe(reads + 1));
  });

  it.each([
    ['a send', false],
    ['a successful Retry', true],
  ])('reads My open orders again at once after %s', async (_name, retry) => {
    const userId = '00000000-0000-4000-8000-000000000201';
    const orders = createMockOrdersService({ orders: [] });
    const { base, store, answer } = controlledService();
    const user = userEvent.setup();
    render(
      <NewOrderPage
        mode="http"
        submissions={store}
        menuService={createMockMenuService({ items: menu })}
        myOrders={{ service: orders, userId }}
      />,
    );
    await screen.findByRole('list', { name: 'Menu' });
    await screen.findByText('You have no open orders.');
    await user.click(screen.getByRole('button', { name: 'Add Menemen' }));
    if (retry) base.failNextCreate('network');
    await user.click(screen.getByRole('button', { name: 'Send to kitchen' }));
    await answer();
    if (retry) {
      // An unclear result doesn't say there is an order.
      expect(orders.calls.list).toHaveLength(2);
      await user.click(screen.getByRole('button', { name: 'Retry' }));
      await answer();
    }

    // Both lists are asked again, long before the next poll.
    await waitFor(() => expect(orders.calls.list).toHaveLength(4));
  });

  const problem = (status: number, code: string, extra: Record<string, unknown> = {}) =>
    new ApiProblemError(status, { type: 'about:blank', title: code, status, code, ...extra });

  const menuCard = (name: string) => screen.getByRole('heading', { name }).closest('li')!;

  it('reads the menu again after a sent order and shows the new portions, with the result and the empty cart as before', async () => {
    const { store, answer } = controlledService();
    const { base, service, setPortions } = changingMenu();
    const { user, order, sendButton } = await renderPage(store, service);
    expect(menuCard('Menemen')).toHaveTextContent('47 portions available');
    const reads = base.calls.length;

    await user.click(sendButton()!);
    setPortions('Menemen', 46);
    await answer();

    await waitFor(() => expect(base.calls.length).toBe(reads + 1));
    await waitFor(() => expect(menuCard('Menemen')).toHaveTextContent('46 portions available'));
    expect(within(order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
    expect(within(order()).getByText('Add dishes from the menu.')).toBeInTheDocument();
  });

  it('reads the menu again after the replay of an order that an earlier unclear send created, and not after the unclear answer', async () => {
    const { base: orders, store, sent, answer } = controlledService();
    const { base, service, setPortions } = changingMenu();
    const { user, order, sendButton } = await renderPage(store, service);
    const reads = base.calls.length;
    orders.failNextCreate('network-after-apply');

    await user.click(sendButton()!);
    await answer();
    expect(within(order()).getByRole('alert')).toHaveTextContent("We couldn't confirm the order.");
    expect(base.calls.length).toBe(reads);

    setPortions('Menemen', 46);
    await user.click(within(order()).getByRole('button', { name: 'Retry' }));
    await answer();
    expect(sent.map((request) => request.key)).toEqual(['key-1', 'key-1']);
    expect(within(order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
    expect(orders.snapshot()).toHaveLength(1);
    await waitFor(() => expect(base.calls.length).toBe(reads + 1));
    await waitFor(() => expect(menuCard('Menemen')).toHaveTextContent('46 portions available'));
  });

  it.each([
    ['insufficient-stock', 'Order not sent: not enough stock'],
    ['menu-item-unavailable', "Order not sent: a dish can't be ordered"],
  ] as const)('reads the menu again after the definite answer %s and keeps the cart and the notice', async (fault, title) => {
    const { base: orders, store, answer } = controlledService();
    const { base, service, setPortions } = changingMenu();
    const { user, order, sendButton } = await renderPage(store, service);
    const reads = base.calls.length;
    orders.failNextCreate(fault);

    await user.click(sendButton()!);
    setPortions('Menemen', 2);
    await answer();

    await waitFor(() => expect(base.calls.length).toBe(reads + 1));
    await waitFor(() => expect(menuCard('Menemen')).toHaveTextContent('2 portions available'));
    expect(within(order()).getByRole('alert')).toHaveTextContent(title);
    expect(within(order()).getByText('Menemen')).toBeInTheDocument();
    expect(within(order()).getByText('Shepherd Salad')).toBeInTheDocument();
  });

  it('does not read the menu again after another rejection', async () => {
    const { store, rejectNext, answer } = controlledService();
    const { base, service } = changingMenu();
    const { user, order, sendButton } = await renderPage(store, service);
    const reads = base.calls.length;
    rejectNext(problem(422, 'VALIDATION_FAILED', { errors: [{ field: 'items', message: 'must not be empty' }] }));

    await user.click(sendButton()!);
    await answer();
    expect(within(order()).getByRole('alert')).toHaveTextContent('Order not sent');
    expect(base.calls.length).toBe(reads);
  });

  it('keeps the result when reading the menu fails, warns that the portions may be out of date and refreshes on request', async () => {
    const { store, answer } = controlledService();
    const { base, service, setPortions } = changingMenu();
    const { user, order, sendButton } = await renderPage(store, service);

    await user.click(sendButton()!);
    base.failNext('server-error');
    await answer();

    expect(within(order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
    const warning = (await screen.findByText("Couldn't refresh the menu.")).closest('[role="status"]') as HTMLElement;
    expect(warning).toHaveTextContent('The portions shown may be out of date.');
    // The last menu stays usable.
    expect(menuCard('Menemen')).toHaveTextContent('47 portions available');
    expect(screen.getByRole('button', { name: 'Add Menemen' })).toBeEnabled();

    setPortions('Menemen', 46);
    await user.click(within(warning).getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.queryByText("Couldn't refresh the menu.")).toBeNull());
    await waitFor(() => expect(menuCard('Menemen')).toHaveTextContent('46 portions available'));
    expect(within(order()).getByRole('status')).toHaveTextContent('Order #1 sent to the kitchen');
  });

  it.each([
    ['409 INSUFFICIENT_STOCK', () => problem(409, 'INSUFFICIENT_STOCK', { shortages: [{ ingredientId: 'i', ingredientName: 'Minced beef', unit: 'g', required: 600, available: 500 }] }), 'Order not sent: not enough stock'],
    ['422 MENU_ITEM_UNAVAILABLE', () => problem(422, 'MENU_ITEM_UNAVAILABLE'), "Order not sent: a dish can't be ordered"],
  ])('unlocks the draft when a Retry is answered with %s, shows it as a rejection and reads the menu again', async (_name, rejection, title) => {
    const { base: orders, store, sent, answer, rejectNext } = controlledService();
    const { base, service } = changingMenu();
    const { user, order, table, sendButton } = await renderPage(store, service);
    orders.failNextCreate('network');
    await user.click(sendButton()!);
    await answer();
    const reads = base.calls.length;

    rejectNext(rejection());
    await user.click(within(order()).getByRole('button', { name: 'Retry' }));
    await answer();

    expect(sent.map((request) => request.key)).toEqual(['key-1', 'key-1']);
    expect(within(order()).getByRole('alert')).toHaveTextContent(title);
    expect(within(order()).queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(table()).not.toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Add Menemen' })).toBeEnabled();
    expect(sendButton()).toBeEnabled();
    await waitFor(() => expect(base.calls.length).toBe(reads + 1));

    // The waiter can change the draft and send it as a new order with a new key.
    await user.click(within(order()).getByRole('button', { name: 'Remove one Shepherd Salad' }));
    await user.click(sendButton()!);
    expect(sent.map((request) => request.key)).toEqual(['key-1', 'key-1', 'key-2']);
    await answer();
  });

  it('says an order exists after 422 IDEMPOTENCY_KEY_REUSED and offers no second send', async () => {
    const { base: orders, store, sent, answer, rejectNext } = controlledService();
    const { base, service } = changingMenu();
    const { user, order, sendButton } = await renderPage(store, service);
    orders.failNextCreate('network');
    await user.click(sendButton()!);
    await answer();
    const reads = base.calls.length;

    rejectNext(problem(422, 'IDEMPOTENCY_KEY_REUSED'));
    await user.click(within(order()).getByRole('button', { name: 'Retry' }));
    await answer();

    const alert = within(order()).getByRole('alert');
    expect(alert).toHaveTextContent('An order already exists for this send');
    expect(within(alert).getByRole('link', { name: 'Open Orders' })).toHaveAttribute('href', '#/waiter/orders');
    expect(within(order()).getByText('Add dishes from the menu.')).toBeInTheDocument();
    expect(sendButton()).toBeDisabled();
    expect(sent).toHaveLength(2);
    await waitFor(() => expect(base.calls.length).toBe(reads + 1));
  });

  it('keeps the draft locked and does not read the menu again when a Retry gets no clear answer', async () => {
    const { base: orders, store, sent, answer, rejectNext } = controlledService();
    const { base, service } = changingMenu();
    const { user, order, table, sendButton } = await renderPage(store, service);
    orders.failNextCreate('network');
    await user.click(sendButton()!);
    await answer();
    const reads = base.calls.length;

    rejectNext(new NetworkError());
    await user.click(within(order()).getByRole('button', { name: 'Retry' }));
    await answer();

    expect(sent).toHaveLength(2);
    expect(within(order()).getByRole('alert')).toHaveTextContent("We couldn't confirm the order.");
    expect(within(order()).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(sendButton()).toBeNull();
    expect(table()).toHaveAttribute('readonly');
    expect(base.calls.length).toBe(reads);
  });
});
