import { useSyncExternalStore } from 'react';
import type { OrdersService } from '../../api/ordersService';
import type { Order, OrderCreate } from '../../api/types';
import { isDefiniteRejection, rejectionView, retryRejectedView, uncertainView, type OutcomeView } from './orderSubmission';

/** One logical order: its Idempotency-Key and the exact body sent with it. */
export interface OrderAttempt {
  key: string;
  body: OrderCreate;
}

export type SubmissionResult =
  /** `afterUnresolved`: the user left an unclear attempt before this send, so a duplicate is possible. */
  | { kind: 'sent'; order: Order; body: OrderCreate; afterUnresolved: boolean }
  /**
   * A first send was rejected, so that request created nothing. `body` is the draft that was sent,
   * so the screen can offer it again. A rejected Retry never ends up here (see `retry`).
   */
  | { kind: 'rejected'; view: OutcomeView; body: OrderCreate };

export type SubmissionState =
  /** The draft can be changed. `result` is the outcome of the last send, if any. */
  | { phase: 'editing'; result: SubmissionResult | null }
  /** A request is in flight; the draft is locked. `retry`: it repeats an unclear attempt. */
  | { phase: 'sending'; attempt: OrderAttempt; retry: boolean }
  /**
   * The result is unknown, so the order may already exist. The draft stays locked to the body that
   * was sent until Retry, or until the user confirms starting a new attempt.
   */
  | { phase: 'uncertain'; attempt: OrderAttempt; view: OutcomeView; confirmingNewAttempt: boolean };

export interface SubmissionSnapshot {
  state: SubmissionState;
  /** The user left an unclear attempt and no later send has been confirmed. */
  unresolvedEarlier: boolean;
  /** Counts finished requests, so a screen can react to each new result once. */
  settledCount: number;
}

/** The part of `window` the store uses for its leave-page warning. */
export type UnloadTarget = Pick<Window, 'addEventListener' | 'removeEventListener'>;

export interface OrderSubmissionStoreOptions {
  createIdempotencyKey?: () => string;
  /** Where the best-effort leave-page warning is registered. Default `window`; `null` turns it off. */
  unloadTarget?: UnloadTarget | null;
}

/**
 * Send to kitchen (#156), kept outside the waiter screen so that a request in flight or an unclear
 * result survives leaving the screen: coming back shows the same locked draft, or the answer that
 * arrived meanwhile. Rules:
 * - a request is sent only by `send` or `retry`, never automatically, and never while one is in flight;
 * - a 4xx answer to a first send is a definite rejection of that request: it created nothing, and
 *   the draft can be changed;
 * - an unclear result keeps the attempt; `retry` sends the same body with the same key;
 * - an answer to a Retry settles the attempt only when it is a success. A rejected Retry (401, 403,
 *   409, 422, ...) keeps the attempt unclear and locked, because the earlier request may still have
 *   created the order. This is deliberately conservative. API contract 0.3.0 (#158) says which
 *   answers to a Retry by the same user with the same key and body are
 *   conclusive: `201`, `409 INSUFFICIENT_STOCK`, `422 MENU_ITEM_UNAVAILABLE` and
 *   `422 IDEMPOTENCY_KEY_REUSED`; the others say nothing about earlier attempts. Using those answers
 *   is a later step. The server keeps a key at least 24 hours from when it starts processing the
 *   request that stores it (a failed request stores nothing), and an earlier request that only
 *   arrives after a Retry was answered isn't covered. So a Retry is not guaranteed to be free of
 *   duplicates, and no client cutoff is chosen here;
 * - leaving an unclear attempt for a new one needs `askNewAttempt` and then `startNewAttempt`
 *   (the duplicate warning); the next send gets a new key.
 *
 * Ownership: the store lives in memory only. It is created next to the `OrdersService` it sends
 * with, and it is not tied to a user. Whoever owns the signed-in session must call `clear()` when
 * the user signs out or changes; answers to requests sent before `clear()` are then ignored.
 * Reloading or closing the page loses the store; the leave-page warning only asks first.
 */
export interface OrderSubmissionStore {
  getSnapshot(): SubmissionSnapshot;
  subscribe(listener: () => void): () => void;
  /** Sends the draft as a new logical order, with a new key. Ignored unless the draft can be edited. */
  send(body: OrderCreate): void;
  /** Sends the unclear attempt again: same body, same key. Only a success settles it. */
  retry(): void;
  /** Shows the duplicate warning before a new attempt. */
  askNewAttempt(): void;
  cancelNewAttempt(): void;
  /** Leaves the unclear attempt after the warning. Nothing is sent. */
  startNewAttempt(): void;
  /** Clears the message of the last send when the draft changes. */
  clearResult(): void;
  /** Forgets the attempt, results and warnings. Late answers to earlier requests are ignored. */
  clear(): void;
}

const INITIAL: SubmissionSnapshot = { state: { phase: 'editing', result: null }, unresolvedEarlier: false, settledCount: 0 };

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
  const createKey = options.createIdempotencyKey ?? (() => crypto.randomUUID());
  const unloadTarget = options.unloadTarget === undefined ? defaultUnloadTarget() : options.unloadTarget;
  const listeners = new Set<() => void>();
  let snapshot = INITIAL;
  // Changes on clear(); a request remembers the generation it was sent in.
  let generation = 0;
  let inFlight = false;
  let warning = false;

  function update(next: Partial<SubmissionSnapshot>) {
    snapshot = { ...snapshot, ...next };
    const unresolved = snapshot.state.phase !== 'editing';
    if (unloadTarget && unresolved !== warning) {
      warning = unresolved;
      if (unresolved) unloadTarget.addEventListener('beforeunload', warnBeforeUnload);
      else unloadTarget.removeEventListener('beforeunload', warnBeforeUnload);
    }
    for (const listener of listeners) listener();
  }

  async function run(attempt: OrderAttempt, retry: boolean) {
    const own = generation;
    inFlight = true;
    update({ state: { phase: 'sending', attempt, retry } });
    try {
      const order = await service.createOrder(attempt.body, attempt.key);
      if (own !== generation) return;
      update({
        state: { phase: 'editing', result: { kind: 'sent', order, body: attempt.body, afterUnresolved: snapshot.unresolvedEarlier } },
        unresolvedEarlier: false,
        settledCount: snapshot.settledCount + 1,
      });
    } catch (error) {
      if (own !== generation) return;
      let state: SubmissionState;
      if (!isDefiniteRejection(error)) {
        state = { phase: 'uncertain', attempt, view: uncertainView(error), confirmingNewAttempt: false };
      } else if (retry) {
        // The earlier request is still unresolved: keep its body, key and lock.
        state = { phase: 'uncertain', attempt, view: retryRejectedView(error), confirmingNewAttempt: false };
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
      void run({ key: createKey(), body: structuredClone(body) }, false);
    },

    retry() {
      const state = snapshot.state;
      if (inFlight || state.phase !== 'uncertain') return;
      void run(state.attempt, true);
    },

    askNewAttempt: () => setConfirming(true),
    cancelNewAttempt: () => setConfirming(false),

    startNewAttempt() {
      const state = snapshot.state;
      if (inFlight || state.phase !== 'uncertain' || !state.confirmingNewAttempt) return;
      update({ state: { phase: 'editing', result: null }, unresolvedEarlier: true });
    },

    clearResult() {
      const state = snapshot.state;
      if (state.phase === 'editing' && state.result !== null) update({ state: { phase: 'editing', result: null } });
    },

    clear() {
      generation += 1;
      inFlight = false;
      update(INITIAL);
    },
  };
}

/** The store's current snapshot, re-rendered on every change. */
export function useOrderSubmission(store: OrderSubmissionStore): SubmissionSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
