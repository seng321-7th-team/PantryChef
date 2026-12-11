import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { OrdersService } from '../../api/ordersService';
import type { Order, OrderCreate } from '../../api/types';
import { createOrderSubmissionStore, type RetryTimers } from './orderSubmissionStore';
import { attemptStorageKey, RETRY_WINDOW_MS, type AttemptStorage } from './unresolvedAttemptStorage';

// The retry window and the per-user storage of unclear attempts (#156), with a controlled clock,
// controlled timers, an in-memory stand-in for sessionStorage and a scripted createOrder. A reload
// is a new store on the same storage; sign-in, expiry and a change of user are `setUser` calls, as
// the session owner will make them. No screen, session or API is involved.

const body: OrderCreate = { tableLabel: 'T12', items: [{ menuItemId: 'm-1', quantity: 2 }] };
const order = { id: 'o-1', orderNumber: 1044 } as Order;
const T0 = Date.UTC(2026, 11, 6, 12, 0, 0);
const MINUTE = 60_000;

function clock() {
  let time = T0;
  const pending: Array<{ at: number; callback: () => void; handle: number }> = [];
  let handles = 0;
  const timers: RetryTimers = {
    setTimeout(callback, ms) {
      handles += 1;
      pending.push({ at: time + ms, callback, handle: handles });
      return handles;
    },
    clearTimeout(handle) {
      const index = pending.findIndex((entry) => entry.handle === handle);
      if (index >= 0) pending.splice(index, 1);
    },
  };
  /** Moves the clock and runs the timers that are due, as the browser would. */
  function advance(ms: number) {
    time += ms;
    for (let runs = 0; ; runs += 1) {
      const due = pending.filter((entry) => entry.at <= time).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      // A timer that keeps setting itself for "now" would hang the browser too.
      if (runs === 20) throw new Error('timers keep firing without the clock moving');
      pending.splice(pending.indexOf(due), 1);
      due.callback();
    }
  }
  return { now: () => time, timers, advance, set: (value: number) => (time = value), pending };
}

function memoryStorage(): AttemptStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (name) => entries.get(name) ?? null,
    setItem: (name, value) => void entries.set(name, value),
    removeItem: (name) => void entries.delete(name),
  };
}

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

const settle = () => new Promise((r) => setTimeout(r, 0));

/** One browser tab: a clock, sessionStorage and a counter for keys shared by every store ("reload"). */
function tab() {
  const time = clock();
  const storage = memoryStorage();
  const { service, requests } = scripted();
  let n = 0;
  /** A new store, as after a page load. */
  function load() {
    return createOrderSubmissionStore(service, {
      createIdempotencyKey: () => `key-${++n}`,
      unloadTarget: null,
      now: time.now,
      timers: time.timers,
      storage,
    });
  }
  return { time, storage, requests, load };
}

function stored(storage: ReturnType<typeof memoryStorage>, userId: string): unknown {
  const raw = storage.entries.get(attemptStorageKey(userId));
  return raw === undefined ? undefined : JSON.parse(raw);
}

async function unclearSend(store: ReturnType<ReturnType<typeof tab>['load']>, requests: ReturnType<typeof tab>['requests']) {
  store.send(body);
  requests[requests.length - 1]!.reject(new NetworkError());
  await settle();
}

describe('retry window', () => {
  it('allows Retry with the same key and body until 10 minutes after the first send, then sends nothing', async () => {
    const { time, requests, load } = tab();
    const store = load();
    store.setUser('u-ayse');
    await unclearSend(store, requests);
    expect(store.getSnapshot().state).toMatchObject({ phase: 'uncertain', retryUntil: T0 + RETRY_WINDOW_MS, retryExpired: false });

    time.advance(RETRY_WINDOW_MS - 1);
    store.retry();
    expect(requests).toHaveLength(2);
    // The Retry doesn't move the window: it still ends 10 minutes after the first send.
    requests[1]!.reject(new NetworkError());
    await settle();
    expect(store.getSnapshot().state).toMatchObject({ phase: 'uncertain', retryUntil: T0 + RETRY_WINDOW_MS, retryExpired: false });

    time.advance(1);
    expect(store.getSnapshot().state).toMatchObject({ phase: 'uncertain', retryExpired: true });
    store.retry();
    expect(requests).toHaveLength(2);
    expect(requests.map((r) => r.key)).toEqual(['key-1', 'key-1']);
    expect(requests[1]!.body).toBe(requests[0]!.body);
  });

  it('marks the attempt expired on time without a click, and never sends by itself', async () => {
    const { time, requests, load } = tab();
    const store = load();
    let changes = 0;
    store.subscribe(() => (changes += 1));
    await unclearSend(store, requests);
    const before = changes;

    time.advance(RETRY_WINDOW_MS);
    expect(changes).toBe(before + 1);
    expect(store.getSnapshot().state).toMatchObject({ phase: 'uncertain', retryExpired: true });
    expect(requests).toHaveLength(1);
    expect(time.pending).toHaveLength(0);
  });

  it('keeps a Retry sent inside the window, even if its answer comes later, and settles it on success', async () => {
    const { time, requests, load } = tab();
    const store = load();
    await unclearSend(store, requests);
    time.advance(9 * MINUTE);
    store.retry();
    time.advance(2 * MINUTE);
    requests[1]!.resolve(order);
    await settle();
    expect(store.getSnapshot().state).toMatchObject({ phase: 'editing', result: { kind: 'sent', order } });
  });

  it('treats a rejected Retry after the window as unclear and expired, not as a rejection', async () => {
    const { time, requests, load } = tab();
    const store = load();
    await unclearSend(store, requests);
    time.advance(9 * MINUTE);
    store.retry();
    time.advance(2 * MINUTE);
    requests[1]!.reject(new ApiProblemError(403, { type: 'about:blank', title: 'Forbidden', status: 403, code: 'FORBIDDEN' }));
    await settle();
    expect(store.getSnapshot().state).toMatchObject({ phase: 'uncertain', retryExpired: true, view: { title: "We still couldn't confirm the order." } });
  });

  it('unlocks the draft when a Retry sent inside the window is answered with a stock answer after the window, and forgets the stored attempt', async () => {
    const { time, storage, requests, load } = tab();
    const store = load();
    store.setUser('u-ayse');
    await unclearSend(store, requests);
    expect(stored(storage, 'u-ayse')).toBeDefined();
    time.advance(9 * MINUTE);
    store.retry();
    time.advance(2 * MINUTE);
    requests[1]!.reject(new ApiProblemError(409, { type: 'about:blank', title: 'Insufficient stock', status: 409, code: 'INSUFFICIENT_STOCK' }));
    await settle();
    // The window limits when a Retry may be sent, not how its answer is read: no order exists for the key.
    expect(store.getSnapshot().state).toMatchObject({ phase: 'editing', result: { kind: 'rejected', body } });
    expect(stored(storage, 'u-ayse')).toBeUndefined();
    // A reload doesn't bring the settled attempt back.
    const reloaded = load();
    reloaded.setUser('u-ayse');
    expect(reloaded.getSnapshot().state).toEqual({ phase: 'editing', result: null });
  });

  it('closes the window when the clock is set back before the first send', async () => {
    const { time, requests, load } = tab();
    const store = load();
    await unclearSend(store, requests);
    time.set(T0 - MINUTE);
    store.retry();
    expect(requests).toHaveLength(1);
    expect(store.getSnapshot().state).toMatchObject({ phase: 'uncertain', retryExpired: true });
  });
});

describe('unclear attempts kept per signed-in user', () => {
  it('stores the key, body and first-send time before the request, and removes them on success', async () => {
    const { storage, requests, load } = tab();
    const store = load();
    store.setUser('u-ayse');
    store.send(body);
    expect(stored(storage, 'u-ayse')).toEqual({ version: 1, userId: 'u-ayse', key: 'key-1', body, firstAttemptAt: T0 });

    requests[0]!.resolve(order);
    await settle();
    expect(stored(storage, 'u-ayse')).toBeUndefined();
  });

  it('removes the stored attempt when a first send is rejected, because that request created nothing', async () => {
    const { storage, requests, load } = tab();
    const store = load();
    store.setUser('u-ayse');
    store.send(body);
    requests[0]!.reject(new ApiProblemError(409, { type: 'about:blank', title: 'Insufficient stock', status: 409, code: 'INSUFFICIENT_STOCK' }));
    await settle();
    expect(store.getSnapshot().state).toMatchObject({ phase: 'editing', result: { kind: 'rejected' } });
    expect(stored(storage, 'u-ayse')).toBeUndefined();
  });

  it('brings the attempt back after a reload with the original key, body and deadline', async () => {
    const { time, storage, requests, load } = tab();
    const first = load();
    first.setUser('u-ayse');
    await unclearSend(first, requests);

    time.advance(6 * MINUTE);
    const reloaded = load();
    expect(reloaded.getSnapshot().state.phase).toBe('editing');
    reloaded.setUser('u-ayse');
    const state = reloaded.getSnapshot().state;
    expect(state).toMatchObject({
      phase: 'uncertain',
      attempt: { key: 'key-1', body },
      retryUntil: T0 + RETRY_WINDOW_MS,
      retryExpired: false,
      view: { title: "We couldn't confirm the order." },
    });

    reloaded.retry();
    expect(requests).toHaveLength(2);
    expect(requests[1]!.key).toBe('key-1');
    expect(requests[1]!.body).toEqual(requests[0]!.body);
    requests[1]!.reject(new NetworkError());
    await settle();

    // A second reload doesn't restart the window either.
    time.advance(3 * MINUTE);
    const again = load();
    again.setUser('u-ayse');
    expect(again.getSnapshot().state).toMatchObject({ phase: 'uncertain', retryUntil: T0 + RETRY_WINDOW_MS, retryExpired: false });
    time.advance(MINUTE);
    expect(again.getSnapshot().state).toMatchObject({ phase: 'uncertain', retryExpired: true });
    again.retry();
    expect(requests).toHaveLength(2);
    expect(stored(storage, 'u-ayse')).toMatchObject({ key: 'key-1', firstAttemptAt: T0 });
  });

  it('brings back an attempt whose request was still running at the reload', () => {
    const { requests, load } = tab();
    const first = load();
    first.setUser('u-ayse');
    first.send(body);

    const reloaded = load();
    reloaded.setUser('u-ayse');
    expect(reloaded.getSnapshot().state).toMatchObject({ phase: 'uncertain', attempt: { key: 'key-1' }, retryExpired: false });
    expect(requests).toHaveLength(1);
  });

  it('shows an attempt that is already past its window as expired after a reload', async () => {
    const { time, requests, load } = tab();
    const first = load();
    first.setUser('u-ayse');
    await unclearSend(first, requests);
    time.advance(RETRY_WINDOW_MS + MINUTE);

    const reloaded = load();
    reloaded.setUser('u-ayse');
    expect(reloaded.getSnapshot().state).toMatchObject({ phase: 'uncertain', retryExpired: true });
    reloaded.retry();
    expect(requests).toHaveLength(1);
  });

  it('hides the attempt when the session expires and gives it back only to the same user', async () => {
    const { storage, requests, load } = tab();
    const store = load();
    store.setUser('u-ayse');
    await unclearSend(store, requests);

    store.setUser(null);
    expect(store.getSnapshot()).toMatchObject({ state: { phase: 'editing', result: null }, unresolvedEarlier: false });
    store.retry();
    expect(requests).toHaveLength(1);
    expect(stored(storage, 'u-ayse')).toMatchObject({ key: 'key-1' });

    store.setUser('u-ayse');
    expect(store.getSnapshot().state).toMatchObject({ phase: 'uncertain', attempt: { key: 'key-1', body } });
  });

  it("never shows or sends another user's attempt, and keeps each user's attempt apart", async () => {
    const { storage, requests, load } = tab();
    const store = load();
    store.setUser('u-ayse');
    await unclearSend(store, requests);

    store.setUser('u-burcu');
    expect(store.getSnapshot().state).toEqual({ phase: 'editing', result: null });
    store.retry();
    expect(requests).toHaveLength(1);

    // The other user's own order gets a new key and its own entry.
    store.send({ items: [{ menuItemId: 'm-2', quantity: 1 }] });
    expect(requests[1]!.key).toBe('key-2');
    requests[1]!.reject(new NetworkError());
    await settle();
    expect(stored(storage, 'u-burcu')).toMatchObject({ userId: 'u-burcu', key: 'key-2' });
    expect(stored(storage, 'u-ayse')).toMatchObject({ userId: 'u-ayse', key: 'key-1', body });

    store.setUser('u-ayse');
    expect(store.getSnapshot().state).toMatchObject({ phase: 'uncertain', attempt: { key: 'key-1', body } });
    store.retry();
    expect(requests[2]).toMatchObject({ key: 'key-1', body });
  });

  it('ignores an entry stored under one user but naming another, or that cannot be read', () => {
    const { storage, load } = tab();
    storage.setItem(attemptStorageKey('u-burcu'), JSON.stringify({ version: 1, userId: 'u-ayse', key: 'k', body, firstAttemptAt: T0 }));
    storage.setItem(attemptStorageKey('u-emre'), '{not json');
    storage.setItem(attemptStorageKey('u-ali'), JSON.stringify({ version: 1, userId: 'u-ali', key: 'k', body: { items: [] }, firstAttemptAt: T0 }));
    const store = load();
    for (const userId of ['u-burcu', 'u-emre', 'u-ali']) {
      store.setUser(userId);
      expect(store.getSnapshot().state.phase).toBe('editing');
      expect(stored(storage, userId)).toBeUndefined();
    }
  });

  it('deletes the attempt on clear() (manual sign-out after the warning)', async () => {
    const { storage, requests, load } = tab();
    const store = load();
    store.setUser('u-ayse');
    await unclearSend(store, requests);

    store.clear();
    store.setUser(null);
    expect(stored(storage, 'u-ayse')).toBeUndefined();
    store.setUser('u-ayse');
    expect(store.getSnapshot().state).toEqual({ phase: 'editing', result: null });
  });

  it('deletes the attempt when the user leaves it after the duplicate warning', async () => {
    const { storage, requests, load } = tab();
    const store = load();
    store.setUser('u-ayse');
    await unclearSend(store, requests);
    store.askNewAttempt();
    store.startNewAttempt();
    expect(stored(storage, 'u-ayse')).toBeUndefined();
  });

  it('settles the stored attempt when a request sent before the session ended succeeds later, without showing it', async () => {
    const { storage, requests, load } = tab();
    const store = load();
    store.setUser('u-ayse');
    store.send(body);
    store.setUser(null);

    requests[0]!.resolve(order);
    await settle();
    expect(store.getSnapshot().state).toEqual({ phase: 'editing', result: null });
    expect(stored(storage, 'u-ayse')).toBeUndefined();
  });

  it('keeps the stored attempt when a request sent before the session ended stays unclear', async () => {
    const { storage, requests, load } = tab();
    const store = load();
    store.setUser('u-ayse');
    store.send(body);
    store.setUser(null);

    requests[0]!.reject(new NetworkError());
    await settle();
    expect(store.getSnapshot().state).toEqual({ phase: 'editing', result: null });
    expect(stored(storage, 'u-ayse')).toMatchObject({ key: 'key-1' });
  });

  it('stores nothing without a signed-in user (mock demo)', async () => {
    const { storage, requests, load } = tab();
    const store = load();
    await unclearSend(store, requests);
    expect(storage.entries.size).toBe(0);
    expect(store.getSnapshot().state.phase).toBe('uncertain');
  });

  it('keeps working in memory when the browser refuses to store the attempt', async () => {
    const time = clock();
    const { service, requests } = scripted();
    const refusing: AttemptStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('quota', 'QuotaExceededError');
      },
      removeItem: () => undefined,
    };
    const store = createOrderSubmissionStore(service, {
      createIdempotencyKey: () => 'key-1',
      unloadTarget: null,
      now: time.now,
      timers: time.timers,
      storage: refusing,
    });
    store.setUser('u-ayse');
    store.send(body);
    requests[0]!.reject(new NetworkError());
    await settle();
    store.retry();
    expect(requests.map((r) => r.key)).toEqual(['key-1', 'key-1']);
  });
});
