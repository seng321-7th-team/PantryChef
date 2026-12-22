import { ApiProblemError } from '../api/errors';
import type { HttpClientOptions, UnauthorizedEvent } from '../api/httpClient';
import type { RequestOptions } from '../api/ordersService';
import type { TokenResponse, User } from '../api/types';
import { safeReturnPath } from './returnPath';
import { toStoredToken, type StoredToken, type TokenStore } from './tokenStore';

export type SignedOutReason = 'none' | 'signed-out' | 'expired';

export type SessionState =
  | { status: 'signed-out'; reason: SignedOutReason; returnTo: string | null }
  /** A stored token is being checked with `GET /auth/me`. */
  | { status: 'restoring' }
  /** `GET /auth/me` failed for another reason than 401. The token is kept; `retry()` checks it again. */
  | { status: 'restore-failed'; error: unknown }
  /** `persisted: false`: the browser didn't store the token, so the session ends when the page is reloaded. */
  | { status: 'signed-in'; user: User; persisted: boolean };

/** The access token expired before a request was sent, so the request was not sent. */
export class SessionExpiredError extends Error {
  constructor() {
    super('The session has expired');
    this.name = 'SessionExpiredError';
  }
}

export interface SessionTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface SessionOptions {
  tokenStore: TokenStore;
  /** `GET /auth/me`. Its HTTP client must use this session's `httpOptions`. */
  loadCurrentUser: (options: RequestOptions) => Promise<User>;
  now?: () => number;
  /** The current location, used for `returnTo` when the session expires. Defaults to the location hash. */
  getCurrentPath?: () => string;
  timers?: SessionTimers;
}

export interface Session {
  getState(): SessionState;
  /** For `useSyncExternalStore`: the listener runs after every state change. */
  subscribe(listener: () => void): () => void;
  /**
   * Restores a stored token (checks its expiry, then loads the user with `GET /auth/me`). After
   * `dispose()` it also resumes: it restarts an interrupted restore and the expiry timer.
   */
  start(): Promise<void>;
  /** Checks the kept token again after `restore-failed`. */
  retry(): Promise<void>;
  /**
   * Stores the token from `POST /auth/login`; the user from the answer is kept in memory only.
   * Throws `InvalidTokenResponseError` for an answer without a usable token or expiry, and then
   * changes nothing.
   */
  signIn(response: TokenResponse): void;
  signOut(): void;
  /** Token provider for the HTTP clients. Throws `SessionExpiredError` once `expiresAt` has passed. */
  getAccessToken(): string | null;
  /** Identity of the current sign-in, read by the HTTP client when a request is sent. */
  getRequestContext(): unknown;
  /** `onUnauthorized` of the protected HTTP clients. A 401 for a request of an earlier sign-in is ignored. */
  handleUnauthorized(event: UnauthorizedEvent): void;
  /** The three HTTP client options of a protected client, bound to this session. */
  readonly httpOptions: Required<Pick<HttpClientOptions, 'getAccessToken' | 'getRequestContext' | 'onUnauthorized'>>;
  /**
   * Stops background work: the expiry timer and a running restore (its answer is ignored). The
   * token, the state and the subscribers stay, and `start()` resumes. Not final, so a component
   * can stop and start the same session when it is mounted again.
   */
  dispose(): void;
}

// Browsers run a longer timeout at once; such a timer is simply set again when it fires early.
const MAX_TIMER_DELAY_MS = 2_147_483_647;

const defaultTimers: SessionTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};

function report(error: unknown) {
  if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
  else console.error(error);
}

/**
 * Session handling decided in #133: the token is kept in a `TokenStore` (`sessionStorage`) as
 * `{ accessToken, expiresAt }`, and the user is loaded with `GET /auth/me` on start and never
 * stored. A 401 on a protected request, or a passed `expiresAt` (on start, before a request or
 * while idle), ends the session as `expired` and keeps the page to return to. Nothing is retried.
 *
 * Each sign-in (or token restored from storage) gets its own identity, and requests carry it, so
 * a 401 for an earlier sign-in can't end a newer one, even with the same token string. Each
 * restore attempt has a generation, so a late `GET /auth/me` answer can't change a newer state.
 */
export function createSession(options: SessionOptions): Session {
  const now = options.now ?? (() => Date.now());
  const timers = options.timers ?? defaultTimers;
  const getCurrentPath = options.getCurrentPath ?? (() => window.location.hash);

  let state: SessionState = { status: 'signed-out', reason: 'none', returnTo: null };
  let token: StoredToken | null = null;
  /** Identity of the current sign-in; a new object for every token that is set. */
  let lifetime: object | null = null;
  let persisted = false;
  let generation = 0;
  let restore: { promise: Promise<void>; controller: AbortController } | null = null;
  let timer: unknown = null;
  const listeners = new Set<() => void>();

  function setState(next: SessionState) {
    state = next;
    for (const listener of [...listeners]) {
      // A failing listener must not stop the others, nor replace the error of the request that caused the change.
      try {
        listener();
      } catch (error) {
        report(error);
      }
    }
  }

  function setToken(next: StoredToken, stored: boolean) {
    token = next;
    lifetime = {};
    persisted = stored;
  }

  function isExpired(candidate: StoredToken): boolean {
    return now() >= candidate.expiresAt;
  }

  function cancelTimer() {
    if (timer !== null) {
      timers.clearTimeout(timer);
      timer = null;
    }
  }

  function scheduleExpiry() {
    cancelTimer();
    const scheduled = token;
    if (scheduled === null) return;
    const delay = Math.min(Math.max(scheduled.expiresAt - now(), 0), MAX_TIMER_DELAY_MS);
    timer = timers.setTimeout(() => {
      timer = null;
      if (token !== scheduled) return;
      // Timers can fire late (sleeping device, background tab) or early: the clock decides.
      if (isExpired(scheduled)) expire();
      else scheduleExpiry();
    }, delay);
  }

  function stopRestore() {
    restore?.controller.abort();
    restore = null;
  }

  function end(next: SessionState) {
    generation += 1;
    stopRestore();
    cancelTimer();
    token = null;
    lifetime = null;
    persisted = false;
    options.tokenStore.clear();
    setState(next);
  }

  function expire() {
    if (token === null) return;
    let returnTo: string | null = null;
    try {
      returnTo = safeReturnPath(getCurrentPath());
    } catch (error) {
      report(error);
    }
    end({ status: 'signed-out', reason: 'expired', returnTo });
  }

  // Async, so that a loader that throws synchronously rejects like a failed request.
  async function loadUser(signal: AbortSignal): Promise<User> {
    return await options.loadCurrentUser({ signal });
  }

  function start(): Promise<void> {
    if (restore !== null) return restore.promise;

    if (state.status === 'signed-in') {
      // Resuming after dispose(): the timer may be gone, and the token may have expired meanwhile.
      if (token !== null && isExpired(token)) expire();
      else if (timer === null) scheduleExpiry();
      return Promise.resolve();
    }

    if (token === null) {
      const stored = options.tokenStore.read();
      if (stored === null) return Promise.resolve();
      setToken(stored, true);
    }
    const current = token!;
    if (isExpired(current)) {
      expire();
      return Promise.resolve();
    }

    generation += 1;
    const attempt = generation;
    const controller = new AbortController();
    setState({ status: 'restoring' });
    scheduleExpiry();

    const promise = loadUser(controller.signal).then(
      (user) => {
        if (attempt !== generation) return;
        restore = null;
        setState({ status: 'signed-in', user, persisted });
      },
      (error: unknown) => {
        if (attempt !== generation) return;
        restore = null;
        if (error instanceof SessionExpiredError) return;
        if (error instanceof ApiProblemError && error.status === 401) {
          expire();
          return;
        }
        setState({ status: 'restore-failed', error });
      },
    );
    restore = { promise, controller };
    return promise;
  }

  function getAccessToken(): string | null {
    if (token === null) return null;
    if (isExpired(token)) {
      expire();
      throw new SessionExpiredError();
    }
    return token.accessToken;
  }

  function getRequestContext(): unknown {
    return lifetime;
  }

  function handleUnauthorized(event: UnauthorizedEvent) {
    if (lifetime === null || event.context !== lifetime) return;
    expire();
  }

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    start,

    retry() {
      if (state.status === 'restore-failed') return start();
      return restore?.promise ?? Promise.resolve();
    },

    signIn(response) {
      const next = toStoredToken(response, now());
      generation += 1;
      stopRestore();
      setToken(next, options.tokenStore.write(next));
      setState({ status: 'signed-in', user: response.user, persisted });
      scheduleExpiry();
    },

    signOut() {
      if (token === null && state.status === 'signed-out') return;
      end({ status: 'signed-out', reason: 'signed-out', returnTo: null });
    },

    getAccessToken,
    getRequestContext,
    handleUnauthorized,
    httpOptions: { getAccessToken, getRequestContext, onUnauthorized: handleUnauthorized },

    dispose() {
      generation += 1;
      stopRestore();
      cancelTimer();
    },
  };
}
