import { useSyncExternalStore } from 'react';
import type { OrdersService } from '../../api/ordersService';
import { randomUuid } from '../../api/randomUuid';
import type { Order, OrderCreate } from '../../api/types';
import {
  isDefiniteRejection,
  isNoOrderAnswer,
  isOrderExistsAnswer,
  orderExistsView,
  recoveredView,
  rejectionView,
  retryRejectedView,
  uncertainView,
  type OutcomeView,
} from './orderSubmission';
import {
  defaultAttemptStorage,
  readAttempt,
  removeAttempt,
  RETRY_WINDOW_MS,
  writeAttempt,
  type AttemptStorage,
} from './unresolvedAttemptStorage';

/** One logical order: its Idempotency-Key and the exact body sent with it. */
export interface OrderAttempt {
  key: string;
  body: OrderCreate;
}

export type SubmissionResult =
  /** `afterUnresolved`: the user left an unclear attempt before this send, so a duplicate is possible. */
  | { kind: 'sent'; order: Order; body: OrderCreate; afterUnresolved: boolean }
  /**
   * A first send was rejected, so that request created nothing; so was a Retry answered with
   * `409 INSUFFICIENT_STOCK` or `422 MENU_ITEM_UNAVAILABLE`, which shows that no order exists for the
   * key. `body` is the draft that was sent, so the screen can offer it again. Any other rejected
   * Retry never ends up here (see `retry`).
   */
  | { kind: 'rejected'; view: OutcomeView; body: OrderCreate }
  /**
   * `422 IDEMPOTENCY_KEY_REUSED`: an order exists for the key. The attempt is settled, and the screen
   * doesn't offer `body` again, so one more click can't create a second order.
   */
  | { kind: 'exists'; view: OutcomeView; body: OrderCreate };

export type SubmissionState =
  /** The draft can be changed. `result` is the outcome of the last send, if any. */
  | { phase: 'editing'; result: SubmissionResult | null }
  /** A request is in flight; the draft is locked. `retry`: it repeats an unclear attempt. */
  | { phase: 'sending'; attempt: OrderAttempt; retry: boolean }
  /**
   * The result is unknown, so the order may already exist. The draft stays locked to the body that
   * was sent until Retry, or until the user confirms starting a new attempt.
   */
  | {
      phase: 'uncertain';
      attempt: OrderAttempt;
      view: OutcomeView;
      confirmingNewAttempt: boolean;
      /** Client time until which Retry may be sent: 10 minutes after the first send (#156). */
      retryUntil: number;
      /**
       * The retry window has passed, so Retry sends nothing. This doesn't show that the order wasn't
       * created; the waiter checks their open orders.
       */
      retryExpired: boolean;
    };

export interface SubmissionSnapshot {
  state: SubmissionState;
  /** The user left an unclear attempt and no later send has been confirmed. */
  unresolvedEarlier: boolean;
  /** Counts finished requests, so a screen can react to each new result once. */
  settledCount: number;
}

/** The part of `window` the store uses for its leave-page warning. */
export type UnloadTarget = Pick<Window, 'addEventListener' | 'removeEventListener'>;

export interface RetryTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface OrderSubmissionStoreOptions {
  createIdempotencyKey?: () => string;
  /** Where the best-effort leave-page warning is registered. Default `window`; `null` turns it off. */
  unloadTarget?: UnloadTarget | null;
  /** Client clock for the retry window. Default `Date.now`. */
  now?: () => number;
  /** Ends the retry window on time. Default the global timers. */
  timers?: RetryTimers;
  /** Where unclear attempts of the signed-in user are kept. Default `sessionStorage`; `null` keeps them in memory only. */
  storage?: AttemptStorage | null;
}

/**
 * Send to kitchen (#156), kept outside the waiter screen so that a request in flight or an unclear
 * result survives leaving the screen: coming back shows the same locked draft, or the answer that
 * arrived meanwhile. Rules:
 * - a request is sent only by `send` or `retry`, never automatically, and never while one is in flight;
 * - a 4xx answer to a first send is a definite rejection of that request: it created nothing, and
 *   the draft can be changed;
 * - an unclear result keeps the attempt; `retry` sends the same body with the same key, but only
 *   before 10 minutes have passed since the first send (#156). After that `retry` sends nothing and
 *   the attempt shows `retryExpired`; the order may still exist;
 * - an answer to a Retry settles the attempt when it is a success, or `409 INSUFFICIENT_STOCK` or
 *   `422 MENU_ITEM_UNAVAILABLE`: API contract 0.3.0 (#158) says that after those no order exists
 *   for the key (the server claims the key first, and a failed request stores nothing). Then the
 *   draft is unlocked like after a rejected first send and its stored attempt is forgotten. Any
 *   other rejected Retry (401, 403, 400, `422 VALIDATION_FAILED`, ...) says nothing about the
 *   earlier request, which may still have created the order, so it keeps the attempt unclear and
 *   locked. `422 IDEMPOTENCY_KEY_REUSED` means an order exists for the key: the attempt is
 *   settled and forgotten, and the result is `exists`. The server keeps a key at least 24 hours from when it starts processing the
 *   request that stores it, and an earlier request that only arrives after a Retry was answered
 *   isn't covered. So a Retry is not guaranteed to be free of duplicates;
 * - leaving an unclear attempt for a new one needs `askNewAttempt` and then `startNewAttempt`
 *   (the duplicate warning); the next send gets a new key.
 *
 * Ownership (#156 retention policy): drafts that were never sent stay in the screen's memory. An
 * attempt that was sent and is not settled is also kept for the signed-in user set with `setUser`,
 * in `storage` (`sessionStorage`: this tab only, lost when the tab is closed), with its key, body and
 * first-send time. The session owner calls:
 * - `setUser(user.id)` after sign-in or a restored session: the user's own unclear attempt comes
 *   back, with its original retry window;
 * - `setUser(null)` when the session expires, and `setUser(otherId)` when the user changes: the
 *   attempt is hidden, not deleted, and only the same user gets it back;
 * - `clear()` on manual sign-out, after warning the user while `state.phase` isn't `'editing'`:
 *   it deletes the attempt.
 * Answers to requests sent before a `setUser` change or `clear()` don't change what is shown; a
 * success or a rejected first send still removes that user's stored attempt. Without a user (the
 * mock demo) nothing is stored, as before. Reloading the page keeps only what is stored; the
 * leave-page warning still asks first.
 */
export interface OrderSubmissionStore {
  getSnapshot(): SubmissionSnapshot;
  subscribe(listener: () => void): () => void;
  /** Sends the draft as a new logical order, with a new key. Ignored unless the draft can be edited. */
  send(body: OrderCreate): void;
  /**
   * Sends the unclear attempt again: same body, same key, only inside the retry window. A success
   * settles it, and so do `409 INSUFFICIENT_STOCK` and `422 MENU_ITEM_UNAVAILABLE` (no order exists,
   * the draft is unlocked); other rejections leave it unclear.
   */
  retry(): void;
  /** Shows the duplicate warning before a new attempt. */
  askNewAttempt(): void;
  cancelNewAttempt(): void;
  /** Leaves the unclear attempt after the warning. Nothing is sent. */
  startNewAttempt(): void;
  /** Clears the message of the last send when the draft changes. */
  clearResult(): void;
  /** Forgets the attempt, results and warnings, also the stored attempt. Late answers to earlier requests are ignored. */
  clear(): void;
  /** The signed-in user, or null. A change hides the current attempt and shows the new user's own stored one. */
  setUser(userId: string | null): void;
}

const INITIAL: SubmissionSnapshot = { state: { phase: 'editing', result: null }, unresolvedEarlier: false, settledCount: 0 };

// Browsers run a longer timeout at once; such a timer is simply set again when it fires early.
const MAX_TIMER_DELAY_MS = 2_147_483_647;

const defaultTimers: RetryTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};

function defaultUnloadTarget(): UnloadTarget | null {
  return typeof window === 'undefined' ? null : window;
}

/** Asks before the page is reloaded or closed. Browsers show their own text and may skip it. */
function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  // Older browsers need returnValue set.
  event.returnValue = '';
}

export function createOrderSubmissionStore(
  service: Pick<OrdersService, 'createOrder'>,
  options: OrderSubmissionStoreOptions = {},
): OrderSubmissionStore {
  const createKey = options.createIdempotencyKey ?? (() => randomUuid());
  const unloadTarget = options.unloadTarget === undefined ? defaultUnloadTarget() : options.unloadTarget;
  const now = options.now ?? Date.now;
  const timers = options.timers ?? defaultTimers;
  const storage = options.storage === undefined ? defaultAttemptStorage() : options.storage;
  const listeners = new Set<() => void>();
  let snapshot = INITIAL;
  // Changes on clear() and setUser(); a request remembers the generation it was sent in.
  let generation = 0;
  let inFlight = false;
  let warning = false;
  let user: string | null = null;
  // Client time of the first send of the current attempt; a Retry or a reload keeps it.
  let firstAttemptAt = 0;
  let expiryTimer: unknown = null;

  /** Retry is allowed from the first send until 10 minutes later. A clock set back also closes it. */
  function windowOpen(): boolean {
    const time = now();
    return time >= firstAttemptAt && time < firstAttemptAt + RETRY_WINDOW_MS;
  }

  function uncertain(attempt: OrderAttempt, view: OutcomeView): SubmissionState {
    return {
      phase: 'uncertain',
      attempt,
      view,
      confirmingNewAttempt: false,
      retryUntil: firstAttemptAt + RETRY_WINDOW_MS,
      retryExpired: !windowOpen(),
    };
  }

  function forget(userId: string | null, key?: string) {
    if (storage && userId !== null) removeAttempt(storage, userId, key);
  }

  function stopExpiryTimer() {
    if (expiryTimer !== null) {
      timers.clearTimeout(expiryTimer);
      expiryTimer = null;
    }
  }

  /** Marks the attempt expired when the window ends, so the screen changes without a click. */
  function watchExpiry() {
    const state = snapshot.state;
    if (state.phase !== 'uncertain' || state.retryExpired) {
      stopExpiryTimer();
      return;
    }
    if (expiryTimer !== null) return;
    const delay = Math.min(Math.max(state.retryUntil - now(), 0), MAX_TIMER_DELAY_MS);
    expiryTimer = timers.setTimeout(() => {
      expiryTimer = null;
      const current = snapshot.state;
      if (current.phase !== 'uncertain' || current.retryExpired) return;
      if (windowOpen()) watchExpiry();
      else update({ state: { ...current, retryExpired: true } });
    }, delay);
  }

  function update(next: Partial<SubmissionSnapshot>) {
    snapshot = { ...snapshot, ...next };
    const unresolved = snapshot.state.phase !== 'editing';
    if (unloadTarget && unresolved !== warning) {
      warning = unresolved;
      if (unresolved) unloadTarget.addEventListener('beforeunload', warnBeforeUnload);
      else unloadTarget.removeEventListener('beforeunload', warnBeforeUnload);
    }
    watchExpiry();
    for (const listener of listeners) listener();
  }

  async function run(attempt: OrderAttempt, retry: boolean) {
    const own = generation;
    const ownUser = user;
    inFlight = true;
    update({ state: { phase: 'sending', attempt, retry } });
    try {
      const order = await service.createOrder(attempt.body, attempt.key);
      // The order exists: its stored attempt is settled, even if the user changed meanwhile.
      forget(ownUser, attempt.key);
      if (own !== generation) return;
      update({
        state: { phase: 'editing', result: { kind: 'sent', order, body: attempt.body, afterUnresolved: snapshot.unresolvedEarlier } },
        unresolvedEarlier: false,
        settledCount: snapshot.settledCount + 1,
      });
    } catch (error) {
      // A rejected first send created nothing; a Retry answered with 409 INSUFFICIENT_STOCK or 422
      // MENU_ITEM_UNAVAILABLE shows that no order exists for the key. Either way nothing is left to recover.
      const orderExists = isOrderExistsAnswer(error);
      const settledAsRejected = !orderExists && isDefiniteRejection(error) && (!retry || isNoOrderAnswer(error));
      if (orderExists || settledAsRejected) forget(ownUser, attempt.key);
      if (own !== generation) return;
      let state: SubmissionState;
      if (orderExists) {
        state = { phase: 'editing', result: { kind: 'exists', view: orderExistsView(), body: attempt.body } };
      } else if (!isDefiniteRejection(error)) {
        state = uncertain(attempt, uncertainView(error));
      } else if (retry && !settledAsRejected) {
        // The earlier request is still unresolved: keep its body, key and lock.
        state = uncertain(attempt, retryRejectedView(error));
      } else {
        state = { phase: 'editing', result: { kind: 'rejected', view: rejectionView(error), body: attempt.body } };
      }
      update({ state, settledCount: snapshot.settledCount + 1 });
    } finally {
      if (own === generation) inFlight = false;
    }
  }

  function setConfirming(confirmingNewAttempt: boolean) {
    const state = snapshot.state;
    if (state.phase === 'uncertain' && state.confirmingNewAttempt !== confirmingNewAttempt) {
      update({ state: { ...state, confirmingNewAttempt } });
    }
  }

  return {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    send(body) {
      if (inFlight || snapshot.state.phase !== 'editing') return;
      // Copied once here; a retry sends exactly this object.
      const attempt = { key: createKey(), body: structuredClone(body) };
      firstAttemptAt = now();
      // Stored before the request, so a reload while it runs still finds the key and body.
      if (storage && user !== null) writeAttempt(storage, { userId: user, ...attempt, firstAttemptAt });
      void run(attempt, false);
    },

    retry() {
      const state = snapshot.state;
      if (inFlight || state.phase !== 'uncertain') return;
      if (!windowOpen()) {
        if (!state.retryExpired) update({ state: { ...state, retryExpired: true } });
        return;
      }
      void run(state.attempt, true);
    },

    askNewAttempt: () => setConfirming(true),
    cancelNewAttempt: () => setConfirming(false),

    startNewAttempt() {
      const state = snapshot.state;
      if (inFlight || state.phase !== 'uncertain' || !state.confirmingNewAttempt) return;
      // The user chose to leave it after the duplicate warning, so it isn't recovered later.
      forget(user, state.attempt.key);
      update({ state: { phase: 'editing', result: null }, unresolvedEarlier: true });
    },

    clearResult() {
      const state = snapshot.state;
      if (state.phase === 'editing' && state.result !== null) update({ state: { phase: 'editing', result: null } });
    },

    clear() {
      generation += 1;
      inFlight = false;
      forget(user);
      update(INITIAL);
    },

    setUser(userId) {
      if (userId === user) return;
      generation += 1;
      inFlight = false;
      user = userId;
      stopExpiryTimer();
      const stored = storage && userId !== null ? readAttempt(storage, userId) : null;
      if (stored === null) {
        update(INITIAL);
        return;
      }
      firstAttemptAt = stored.firstAttemptAt;
      update({ ...INITIAL, state: uncertain({ key: stored.key, body: stored.body }, recoveredView()) });
    },
  };
}

/** The store's current snapshot, re-rendered on every change. */
export function useOrderSubmission(store: OrderSubmissionStore): SubmissionSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
