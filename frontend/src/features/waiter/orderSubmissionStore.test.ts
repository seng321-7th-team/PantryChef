import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { OrdersService } from '../../api/ordersService';
import type { Order, OrderCreate } from '../../api/types';
import { createOrderSubmissionStore, type UnloadTarget } from './orderSubmissionStore';

// Unit tests of the store with a scripted createOrder; no screen and no API.

const body: OrderCreate = { tableLabel: 'T12', items: [{ menuItemId: 'm-1', quantity: 2 }] };
const order = { id: 'o-1', orderNumber: 1044 } as Order;

/** createOrder answers only when the test settles the request. */
function scripted() {
  const requests: Array<{ body: OrderCreate; key: string; resolve: (o: Order) => void; reject: (e: unknown) => void }> = [];
  const service: Pick<OrdersService, 'createOrder'> = {
    createOrder: (sentBody, key) =>
      new Promise<Order>((resolve, reject) => {
        requests.push({ body: sentBody, key, resolve, reject });
      }),
  };
  return { service, requests };
}

function fakeWindow() {
  const listeners = new Set<EventListenerOrEventListenerObject>();
  const target: UnloadTarget = {
    addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
      if (type === 'beforeunload') listeners.add(listener);
    },
    removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
      if (type === 'beforeunload') listeners.delete(listener);
    },
  } as UnloadTarget;
  return { target, listeners };
}

function setup() {
  const { service, requests } = scripted();
  const unload = fakeWindow();
  let n = 0;
  const store = createOrderSubmissionStore(service, { createIdempotencyKey: () => `key-${++n}`, unloadTarget: unload.target });
  return { store, requests, unload };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('createOrderSubmissionStore', () => {
  it('sends once while a request is in flight and keeps a copy of the body', async () => {
    const { store, requests } = setup();
    const draft = structuredClone(body);
    store.send(draft);
    store.send(draft);
    store.retry();
    draft.items[0]!.quantity = 9;

    expect(requests).toHaveLength(1);
    expect(store.getSnapshot().state).toEqual({ phase: 'sending', attempt: { key: 'key-1', body }, retry: false });
    requests[0]!.resolve(order);
    await settle();
    expect(store.getSnapshot().state).toEqual({
      phase: 'editing',
      result: { kind: 'sent', order, body, afterUnresolved: false },
    });
  });

  it('keeps an unclear attempt and retries it with the identical body and key, only when asked', async () => {
    const { store, requests } = setup();
    store.send(body);
    requests[0]!.reject(new NetworkError());
    await settle();
    expect(store.getSnapshot().state.phase).toBe('uncertain');
    await settle();
    expect(requests).toHaveLength(1);

    store.retry();
    store.retry();
    expect(requests).toHaveLength(2);
    expect(requests[1]!.key).toBe(requests[0]!.key);
    expect(requests[1]!.body).toBe(requests[0]!.body);
  });

  const problem = (status: number, code: string, extra = {}) =>
    new ApiProblemError(status, { type: 'about:blank', title: code, status, code, ...extra });

  it.each([
    ['401 UNAUTHENTICATED', () => problem(401, 'UNAUTHENTICATED')],
    ['403 FORBIDDEN', () => problem(403, 'FORBIDDEN')],
    ['422 VALIDATION_FAILED', () => problem(422, 'VALIDATION_FAILED')],
    ['404 without Problem Details', () => new ApiProblemError(404)],
  ])('keeps the attempt unclear and locked when a Retry is answered with %s', async (_name, rejection) => {
    const { store, requests } = setup();
    store.send(body);
    requests[0]!.reject(new NetworkError());
    await settle();

    store.retry();
    expect(store.getSnapshot().state).toMatchObject({ phase: 'sending', retry: true });
    requests[1]!.reject(rejection());
    await settle();

    const state = store.getSnapshot().state;
    expect(state).toMatchObject({ phase: 'uncertain', attempt: { key: 'key-1' }, confirmingNewAttempt: false });
    expect(state.phase === 'uncertain' && state.attempt.body).toBe(requests[0]!.body);
    expect(state.phase === 'uncertain' && state.view.title).toBe("We still couldn't confirm the order.");
    expect(store.getSnapshot().settledCount).toBe(2);
  });

  it.each([
    ['a first send', false],
    ['a Retry', true],
  ])('settles the attempt when %s is answered with 422 IDEMPOTENCY_KEY_REUSED: an order exists', async (_name, retry) => {
    const { store, requests } = setup();
    store.send(body);
    if (retry) {
      requests[0]!.reject(new NetworkError());
      await settle();
      store.retry();
    }
    requests.at(-1)!.reject(problem(422, 'IDEMPOTENCY_KEY_REUSED'));
    await settle();

    expect(store.getSnapshot().state).toMatchObject({
      phase: 'editing',
      result: { kind: 'exists', view: { title: 'An order already exists for this send' } },
    });
  });

  it.each([
    ['409 INSUFFICIENT_STOCK', () => problem(409, 'INSUFFICIENT_STOCK', { shortages: [{ ingredientId: 'i', ingredientName: 'Minced beef', unit: 'g', required: 600, available: 500 }] }), 'Order not sent: not enough stock'],
    ['422 MENU_ITEM_UNAVAILABLE', () => problem(422, 'MENU_ITEM_UNAVAILABLE'), "Order not sent: a dish can't be ordered"],
  ])('unlocks the draft when a Retry is answered with %s: no order exists for the key', async (_name, rejection, title) => {
    const { store, requests } = setup();
    store.send(body);
    requests[0]!.reject(new NetworkError());
    await settle();

    store.retry();
    requests[1]!.reject(rejection());
    await settle();

    const snapshot = store.getSnapshot();
    expect(snapshot.state).toMatchObject({ phase: 'editing', result: { kind: 'rejected', body, view: { title } } });
    expect(snapshot.settledCount).toBe(2);
    expect(snapshot.unresolvedEarlier).toBe(false);
    // The draft can be sent again as a new order, with a new key; nothing was sent by itself.
    expect(requests).toHaveLength(2);
    store.send(body);
    expect(requests).toHaveLength(3);
    expect(requests[2]!.key).toBe('key-2');
  });

  it('keeps the safeguards through several rejected Retries and settles only on a success', async () => {
    const { store, requests } = setup();
    store.send(body);
    requests[0]!.reject(new NetworkError());
    await settle();

    store.retry();
    requests[1]!.reject(problem(403, 'FORBIDDEN'));
    await settle();
    // Still locked: a new send is ignored and a new attempt needs the warning first.
    store.send({ items: [{ menuItemId: 'm-9', quantity: 1 }] });
    store.startNewAttempt();
    expect(store.getSnapshot().state.phase).toBe('uncertain');
    expect(requests).toHaveLength(2);

    store.retry();
    const errors = [{ field: 'items', message: 'must not be empty' }];
    requests[2]!.reject(problem(422, 'VALIDATION_FAILED', { errors }));
    await settle();
    const afterValidation = store.getSnapshot().state;
    expect(afterValidation.phase).toBe('uncertain');
    expect(afterValidation.phase === 'uncertain' && afterValidation.view.lines).toEqual(['items: must not be empty']);

    store.retry();
    requests[3]!.resolve(order);
    await settle();
    expect(store.getSnapshot().state).toEqual({ phase: 'editing', result: { kind: 'sent', order, body, afterUnresolved: false } });
    expect(requests.map((r) => r.key)).toEqual(['key-1', 'key-1', 'key-1', 'key-1']);
    for (const request of requests) expect(request.body).toBe(requests[0]!.body);
  });

  it('still treats a rejected first send as rejected after an earlier unclear attempt was left', async () => {
    const { store, requests } = setup();
    store.send(body);
    requests[0]!.reject(new NetworkError());
    await settle();
    store.askNewAttempt();
    store.startNewAttempt();

    store.send(body);
    requests[1]!.reject(problem(409, 'INSUFFICIENT_STOCK'));
    await settle();
    expect(store.getSnapshot()).toMatchObject({
      state: { phase: 'editing', result: { kind: 'rejected' } },
      unresolvedEarlier: true,
    });
    expect(requests[1]!.key).toBe('key-2');
  });

  it('records an answer that arrives with no screen subscribed', async () => {
    const { store, requests } = setup();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.send(body);
    unsubscribe();

    requests[0]!.reject(new ApiProblemError(409, { type: 'about:blank', title: 'Insufficient stock', status: 409, code: 'INSUFFICIENT_STOCK' }));
    await settle();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).toMatchObject({
      state: { phase: 'editing', result: { kind: 'rejected', body } },
      settledCount: 1,
    });
  });

  it('starts a new attempt only after the warning was asked for, then uses a new key', async () => {
    const { store, requests } = setup();
    store.send(body);
    requests[0]!.reject(new NetworkError());
    await settle();

    store.startNewAttempt();
    expect(store.getSnapshot().state.phase).toBe('uncertain');
    store.askNewAttempt();
    store.cancelNewAttempt();
    store.startNewAttempt();
    expect(store.getSnapshot().state.phase).toBe('uncertain');

    store.askNewAttempt();
    store.startNewAttempt();
    expect(store.getSnapshot()).toMatchObject({ state: { phase: 'editing', result: null }, unresolvedEarlier: true });
    expect(requests).toHaveLength(1);

    store.send(body);
    expect(requests[1]!.key).toBe('key-2');
    requests[1]!.resolve(order);
    await settle();
    expect(store.getSnapshot()).toMatchObject({
      state: { result: { kind: 'sent', afterUnresolved: true } },
      unresolvedEarlier: false,
    });
  });

  it('forgets everything on clear() and ignores late answers to earlier requests', async () => {
    const { store, requests } = setup();
    store.send(body);
    store.clear();
    expect(store.getSnapshot()).toEqual({ state: { phase: 'editing', result: null }, unresolvedEarlier: false, settledCount: 0 });

    // A new send is allowed at once; the old answer must not overwrite it.
    store.send({ items: [{ menuItemId: 'm-2', quantity: 1 }] });
    expect(requests.map((r) => r.key)).toEqual(['key-1', 'key-2']);
    requests[0]!.resolve(order);
    await settle();
    expect(store.getSnapshot().state).toMatchObject({ phase: 'sending', attempt: { key: 'key-2' } });

    requests[1]!.reject(new NetworkError());
    await settle();
    expect(store.getSnapshot().state.phase).toBe('uncertain');

    // An unclear attempt is dropped too, with its warning state; a later send gets a new key.
    store.clear();
    expect(store.getSnapshot().state).toEqual({ phase: 'editing', result: null });
    store.send(body);
    expect(requests[2]!.key).toBe('key-3');
  });

  it('asks before the page is left only while a send is running or unclear', async () => {
    const { store, requests, unload } = setup();
    expect(unload.listeners.size).toBe(0);

    store.send(body);
    expect(unload.listeners.size).toBe(1);
    const event = new Event('beforeunload', { cancelable: true });
    const [listener] = [...unload.listeners] as Array<(e: Event) => void>;
    listener!(event);
    expect(event.defaultPrevented).toBe(true);

    requests[0]!.reject(new NetworkError());
    await settle();
    expect(unload.listeners.size).toBe(1);
    store.retry();
    requests[1]!.resolve(order);
    await settle();
    expect(unload.listeners.size).toBe(0);

    store.send(body);
    expect(unload.listeners.size).toBe(1);
    store.clear();
    expect(unload.listeners.size).toBe(0);
  });
});
