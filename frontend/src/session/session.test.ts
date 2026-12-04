import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvalidCredentialsError } from '../api/authService';
import { ApiProblemError, isUncertainOutcome, NetworkError } from '../api/errors';
import { createHttpAuthService } from '../api/httpAuthService';
import { createHttpOrdersService } from '../api/httpOrdersService';
import type { TokenResponse, User } from '../api/types';
import {
  createSession,
  SessionExpiredError,
  type SessionOptions,
  type SessionState,
  type SessionTimers,
} from './session';
import {
  createSessionStorageTokenStore,
  InvalidTokenResponseError,
  TOKEN_STORAGE_KEY,
  type StoredToken,
  type TokenStore,
} from './tokenStore';

// The session with the real HTTP adapters and controlled fetch responses; no running backend.

const T0 = 1_700_000_000_000;

const user: User = {
  id: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01',
  username: 'waiter01',
  fullName: 'Demo Waiter',
  role: 'WAITER',
  permissions: [],
  active: true,
  createdAt: '2026-11-01T09:00:00Z',
};
const otherUser: User = { ...user, id: '8a2b0c4d-1e3f-4a5b-9c6d-7e8f9a0b1c2d', username: 'chef01', role: 'CHEF' };

function tokenResponse(accessToken: string, who: User = user, expiresIn = 3600): TokenResponse {
  return { accessToken, tokenType: 'Bearer', expiresIn, user: who };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problem(status: number, code: string) {
  return new Response(JSON.stringify({ type: 'about:blank', title: code, status, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function memoryTokenStore(initial: StoredToken | null = null) {
  let value = initial;
  const store: TokenStore = {
    read: () => value,
    write: (token) => {
      value = { accessToken: token.accessToken, expiresAt: token.expiresAt };
      return true;
    },
    clear: () => {
      value = null;
    },
  };
  return { store, current: () => value };
}

function manualTimers() {
  const pending = new Map<number, { callback: () => void; ms: number }>();
  let next = 0;
  const timers: SessionTimers = {
    setTimeout: (callback, ms) => {
      next += 1;
      pending.set(next, { callback, ms });
      return next;
    },
    clearTimeout: (handle) => {
      pending.delete(handle as number);
    },
  };
  return {
    timers,
    delays: () => [...pending.values()].map((timer) => timer.ms),
    fire() {
      const due = [...pending.values()];
      pending.clear();
      for (const timer of due) timer.callback();
    },
  };
}

type FetchHandler = (url: string, init: RequestInit) => Promise<Response>;

/** A session wired to the real auth and orders adapters, as the app will do it. */
function setup(
  options: {
    stored?: StoredToken | null;
    path?: string;
    fetch?: FetchHandler;
    tokenStore?: TokenStore;
    loadCurrentUser?: SessionOptions['loadCurrentUser'];
  } = {},
) {
  let clock = T0;
  const tokens = memoryTokenStore(options.stored ?? null);
  const timers = manualTimers();
  const handler: { current: FetchHandler } = { current: options.fetch ?? (async () => json(user)) };
  const fetchImpl = vi.fn<typeof fetch>((input, init) => handler.current(String(input), init ?? {}));

  const session = createSession({
    tokenStore: options.tokenStore ?? tokens.store,
    loadCurrentUser: options.loadCurrentUser ?? ((requestOptions) => auth.getCurrentUser(requestOptions)),
    now: () => clock,
    getCurrentPath: () => options.path ?? '#/waiter/orders',
    timers: timers.timers,
  });
  const clientOptions = { baseUrl: '/v1', ...session.httpOptions, fetchImpl };
  const auth = createHttpAuthService(clientOptions);
  const orders = createHttpOrdersService(clientOptions);

  const states: SessionState[] = [];
  session.subscribe(() => states.push(session.getState()));

  return {
    session,
    auth,
    orders,
    tokens,
    timers,
    fetchImpl,
    states,
    respond: (next: FetchHandler) => {
      handler.current = next;
    },
    advance: (ms: number) => {
      clock += ms;
    },
    authorization: (call = 0) => new Headers(fetchImpl.mock.calls[call]![1]!.headers).get('Authorization'),
  };
}

const valid = (accessToken = 'stored-token'): StoredToken => ({ accessToken, expiresAt: T0 + 60_000 });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('session start', () => {
  it('stays signed out without a stored token and sends no request', async () => {
    const t = setup();
    await t.session.start();
    expect(t.session.getState()).toEqual({ status: 'signed-out', reason: 'none', returnTo: null });
    expect(t.fetchImpl).not.toHaveBeenCalled();
  });

  it('loads the user with GET /auth/me and the stored token', async () => {
    const t = setup({ stored: valid() });

    const started = t.session.start();
    expect(t.session.getState()).toEqual({ status: 'restoring' });
    await started;

    expect(String(t.fetchImpl.mock.calls[0]![0])).toBe('/v1/auth/me');
    expect(t.authorization()).toBe('Bearer stored-token');
    expect(t.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });
    expect(t.tokens.current()).toEqual(valid());
  });

  it('clears an expired stored token without a request and keeps the page to return to', async () => {
    const t = setup({ stored: { accessToken: 'old', expiresAt: T0 }, path: '#/manager/inventory' });
    await t.session.start();
    expect(t.fetchImpl).not.toHaveBeenCalled();
    expect(t.tokens.current()).toBeNull();
    expect(t.session.getState()).toEqual({ status: 'signed-out', reason: 'expired', returnTo: '/manager/inventory' });
  });

  it('ends the session once when GET /auth/me answers 401', async () => {
    const t = setup({ stored: valid(), fetch: async () => problem(401, 'UNAUTHENTICATED') });
    await t.session.start();
    expect(t.tokens.current()).toBeNull();
    expect(t.states.filter((state) => state.status === 'signed-out')).toEqual([
      { status: 'signed-out', reason: 'expired', returnTo: '/waiter/orders' },
    ]);
  });

  it.each([
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch')), NetworkError],
    ['a 500 answer', () => Promise.resolve(problem(500, 'INTERNAL_ERROR')), ApiProblemError],
    ['a 503 answer', () => Promise.resolve(problem(503, 'SERVICE_UNAVAILABLE')), ApiProblemError],
  ])('keeps the token and offers retry after %s, without a signed-in user', async (_case, failure, errorType) => {
    const t = setup({ stored: valid(), fetch: failure });

    await t.session.start();

    const state = t.session.getState();
    expect(state.status).toBe('restore-failed');
    expect(state).not.toHaveProperty('user');
    expect((state as { error: unknown }).error).toBeInstanceOf(errorType);
    expect(t.tokens.current()).toEqual(valid());

    t.respond(async () => json(user));
    await t.session.retry();
    expect(t.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });
  });

  it('still expires on a protected 401 while restoration has failed', async () => {
    const t = setup({ stored: valid(), fetch: () => Promise.reject(new TypeError('Failed to fetch')) });
    await t.session.start();

    t.respond(async () => problem(401, 'UNAUTHENTICATED'));
    await t.orders.listOrders({ status: 'PENDING', sort: 'createdAt', page: 1, size: 20 }).catch(() => undefined);

    expect(t.session.getState()).toMatchObject({ status: 'signed-out', reason: 'expired' });
    expect(t.tokens.current()).toBeNull();
  });

  it('sends one request for overlapping restore calls', async () => {
    const me = deferred<Response>();
    const t = setup({ stored: valid(), fetch: () => me.promise });

    const first = t.session.start();
    const second = t.session.start();
    const third = t.session.retry();
    me.resolve(json(user));
    await Promise.all([first, second, third]);

    expect(t.fetchImpl).toHaveBeenCalledTimes(1);
    expect(t.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });
  });
});

describe('stale answers', () => {
  it('ignores a restore that finishes after sign-out, and cancels its request', async () => {
    const me = deferred<Response>();
    const t = setup({ stored: valid(), fetch: () => me.promise });

    const started = t.session.start();
    t.session.signOut();
    me.resolve(json(user));
    await started;

    expect(t.session.getState()).toEqual({ status: 'signed-out', reason: 'signed-out', returnTo: null });
    expect(t.fetchImpl.mock.calls[0]![1]!.signal?.aborted).toBe(true);
  });

  it('ignores a restore answer, success or 401, after a new sign-in', async () => {
    for (const late of [() => json(user), () => problem(401, 'UNAUTHENTICATED')]) {
      const me = deferred<Response>();
      const t = setup({ stored: valid('old-token'), fetch: () => me.promise });

      const started = t.session.start();
      t.session.signIn(tokenResponse('new-token', otherUser));
      me.resolve(late());
      await started;

      expect(t.session.getState()).toEqual({ status: 'signed-in', user: otherUser, persisted: true });
      expect(t.tokens.current()?.accessToken).toBe('new-token');
    }
  });

  it('ignores a 401 for an old token that arrives after a new sign-in', async () => {
    const answer = deferred<Response>();
    const t = setup({ fetch: () => answer.promise });
    t.session.signIn(tokenResponse('token-a'));

    const oldRequest = t.orders.listOrders({ status: 'PENDING', sort: 'createdAt', page: 1, size: 20 });
    await vi.waitFor(() => expect(t.fetchImpl).toHaveBeenCalledTimes(1));
    t.session.signOut();
    t.session.signIn(tokenResponse('token-b', otherUser));
    answer.resolve(problem(401, 'UNAUTHENTICATED'));

    await expect(oldRequest).rejects.toBeInstanceOf(ApiProblemError);
    expect(t.authorization()).toBe('Bearer token-a');
    expect(t.session.getState()).toEqual({ status: 'signed-in', user: otherUser, persisted: true });
    expect(t.tokens.current()?.accessToken).toBe('token-b');
  });

  it('ends the session only once for parallel 401s', async () => {
    const t = setup({ fetch: async () => problem(401, 'UNAUTHENTICATED') });
    t.session.signIn(tokenResponse('token-a'));
    t.states.length = 0;

    const query = { status: 'PENDING', sort: 'createdAt', page: 1, size: 20 } as const;
    await Promise.allSettled([t.orders.listOrders(query), t.orders.listOrders(query), t.auth.getCurrentUser()]);

    expect(t.states).toEqual([{ status: 'signed-out', reason: 'expired', returnTo: '/waiter/orders' }]);
  });
});

describe('sign-in and sign-out', () => {
  it('stores the token and keeps the user from the answer without calling /auth/me', () => {
    const t = setup();
    t.session.signIn(tokenResponse('token-a', user, 900));
    expect(t.tokens.current()).toEqual({ accessToken: 'token-a', expiresAt: T0 + 900_000 });
    expect(t.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });
    expect(t.fetchImpl).not.toHaveBeenCalled();
  });

  it('clears the token on sign-out and keeps no page to return to', () => {
    const t = setup();
    t.session.signIn(tokenResponse('token-a'));
    t.session.signOut();
    expect(t.tokens.current()).toBeNull();
    expect(t.session.getState()).toEqual({ status: 'signed-out', reason: 'signed-out', returnTo: null });
    expect(t.session.getAccessToken()).toBeNull();
  });

  it('keeps a wrong-credentials 401 on login away from the session', async () => {
    const t = setup({ fetch: async () => problem(401, 'INVALID_CREDENTIALS') });
    t.session.signIn(tokenResponse('token-a'));

    const error = await t.auth.login({ username: 'waiter01', password: 'wrong-password' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(InvalidCredentialsError);
    expect(t.authorization()).toBeNull();
    expect(t.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });
    expect(t.tokens.current()?.accessToken).toBe('token-a');
  });

  it('does not end the session on 403', async () => {
    const t = setup({ fetch: async () => problem(403, 'FORBIDDEN') });
    t.session.signIn(tokenResponse('token-a'));
    await t.orders.listOrders({ status: 'PENDING', sort: 'createdAt', page: 1, size: 20 }).catch(() => undefined);
    expect(t.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });
  });

  it('sends a write once on 401, ends the session and returns the original error', async () => {
    const t = setup({ fetch: async () => problem(401, 'UNAUTHENTICATED'), path: '#/chef/kitchen' });
    t.session.signIn(tokenResponse('token-a'));

    const error = await t.orders
      .updateOrderStatus('o-1', { status: 'PREPARING' }, 'key-1')
      .catch((e: unknown) => e);

    expect(t.fetchImpl).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect((error as ApiProblemError).status).toBe(401);
    expect(t.session.getState()).toEqual({ status: 'signed-out', reason: 'expired', returnTo: '/chef/kitchen' });
  });

  it('keeps the request error when a listener fails during expiry', async () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    const t = setup({ fetch: async () => problem(401, 'UNAUTHENTICATED') });
    t.session.signIn(tokenResponse('token-a'));
    const listenerError = new Error('listener failed');
    t.session.subscribe(() => {
      throw listenerError;
    });

    const error = await t.auth.getCurrentUser().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiProblemError);
    expect(reportError).toHaveBeenCalledWith(listenerError);
    expect(t.session.getState()).toMatchObject({ status: 'signed-out', reason: 'expired' });
  });
});

describe('expiry', () => {
  it('sends no request once expiresAt has passed and ends the session', async () => {
    const t = setup({ path: '#/manager/recipes' });
    t.session.signIn(tokenResponse('token-a', user, 60));
    t.advance(60_000);

    const error = await t.orders
      .updateOrderStatus('o-1', { status: 'PREPARING' }, 'key-1')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(SessionExpiredError);
    expect(isUncertainOutcome(error)).toBe(false);
    expect(t.fetchImpl).not.toHaveBeenCalled();
    expect(t.session.getState()).toEqual({ status: 'signed-out', reason: 'expired', returnTo: '/manager/recipes' });
  });

  it('ends an idle session when its timer fires and the clock has passed expiresAt', () => {
    const t = setup();
    t.session.signIn(tokenResponse('token-a', user, 60));
    expect(t.timers.delays()).toEqual([60_000]);

    // The timer fires late (device asleep): the clock says the token has expired.
    t.advance(5 * 60_000);
    t.timers.fire();

    expect(t.session.getState()).toMatchObject({ status: 'signed-out', reason: 'expired' });
    expect(t.tokens.current()).toBeNull();
  });

  it('waits again when the timer fires before expiresAt', () => {
    const t = setup();
    t.session.signIn(tokenResponse('token-a', user, 60));

    t.advance(59_000);
    t.timers.fire();
    expect(t.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });
    expect(t.timers.delays()).toEqual([1_000]);

    t.advance(1_000);
    t.timers.fire();
    expect(t.session.getState()).toMatchObject({ status: 'signed-out', reason: 'expired' });
  });

  it('does not let the timer of an earlier sign-in end a newer session', () => {
    const t = setup();
    t.session.signIn(tokenResponse('token-a', user, 60));
    t.session.signIn(tokenResponse('token-b', otherUser, 3600));
    expect(t.timers.delays()).toEqual([3_600_000]);

    t.advance(61_000);
    t.timers.fire();
    expect(t.session.getState()).toEqual({ status: 'signed-in', user: otherUser, persisted: true });
  });

  it('times out while restoring too', async () => {
    const t = setup({ stored: { accessToken: 'stored-token', expiresAt: T0 + 1_000 }, fetch: () => new Promise(() => {}) });
    void t.session.start();
    await vi.waitFor(() => expect(t.fetchImpl).toHaveBeenCalledTimes(1));
    t.advance(1_000);
    t.timers.fire();
    expect(t.session.getState()).toMatchObject({ status: 'signed-out', reason: 'expired' });
    expect(t.fetchImpl.mock.calls[0]![1]!.signal?.aborted).toBe(true);
  });
});

/** A Storage whose writes can be made to fail, shared by the store instances of one "tab". */
function flakyStorage() {
  const values = new Map<string, string>();
  const control = { failWrites: false };
  const storage: Storage = {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => {
      if (control.failWrites) throw new DOMException('full', 'QuotaExceededError');
      values.set(key, String(value));
    },
  };
  return { storage, control };
}

describe('storage failures', () => {
  it('does not bring back an older token on reload when storing a new one fails', async () => {
    const tab = flakyStorage();
    const first = setup({ tokenStore: createSessionStorageTokenStore(tab.storage) });
    first.session.signIn(tokenResponse('token-a'));
    expect(first.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });

    tab.control.failWrites = true;
    first.session.signIn(tokenResponse('token-b', otherUser));

    expect(first.session.getState()).toEqual({ status: 'signed-in', user: otherUser, persisted: false });
    expect(first.session.getAccessToken()).toBe('token-b');
    expect(tab.storage.getItem(TOKEN_STORAGE_KEY)).toBeNull();

    // Reload: a new store and session on the same tab storage.
    const reloaded = setup({ tokenStore: createSessionStorageTokenStore(tab.storage) });
    await reloaded.session.start();
    expect(reloaded.session.getState()).toEqual({ status: 'signed-out', reason: 'none', returnTo: null });
    expect(reloaded.fetchImpl).not.toHaveBeenCalled();
  });

  it('restores nothing after sign-out, and the stored token after a plain reload', async () => {
    const tab = flakyStorage();
    const first = setup({ tokenStore: createSessionStorageTokenStore(tab.storage) });
    first.session.signIn(tokenResponse('token-a'));

    const reloaded = setup({ tokenStore: createSessionStorageTokenStore(tab.storage) });
    await reloaded.session.start();
    expect(reloaded.authorization()).toBe('Bearer token-a');
    expect(reloaded.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });

    reloaded.session.signOut();
    const afterSignOut = setup({ tokenStore: createSessionStorageTokenStore(tab.storage) });
    await afterSignOut.session.start();
    expect(afterSignOut.session.getState()).toEqual({ status: 'signed-out', reason: 'none', returnTo: null });
    expect(afterSignOut.fetchImpl).not.toHaveBeenCalled();
  });
});

describe('invalid expiresIn', () => {
  it.each([
    ['missing', undefined],
    ['a string', '3600'],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['zero', 0],
    ['negative', -60],
    ['a fraction', 1.5],
  ])('rejects %s without signing in, storing a token or starting a timer', (_case, expiresIn) => {
    const t = setup();
    const response = { ...tokenResponse('token-a'), expiresIn } as unknown as TokenResponse;

    expect(() => t.session.signIn(response)).toThrow(InvalidTokenResponseError);

    expect(t.session.getState()).toEqual({ status: 'signed-out', reason: 'none', returnTo: null });
    expect(t.tokens.current()).toBeNull();
    expect(t.session.getAccessToken()).toBeNull();
    expect(t.timers.delays()).toEqual([]);
  });

  it('keeps the current session when a later answer is invalid', () => {
    const t = setup();
    t.session.signIn(tokenResponse('token-a'));
    const invalid = { ...tokenResponse('token-b', otherUser), expiresIn: Number.NaN };

    expect(() => t.session.signIn(invalid)).toThrow(InvalidTokenResponseError);
    expect(t.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });
    expect(t.session.getAccessToken()).toBe('token-a');
    expect(t.timers.delays()).toEqual([3_600_000]);
  });
});

describe('request ownership with a reused token', () => {
  const query = { status: 'PENDING', sort: 'createdAt', page: 1, size: 20 } as const;

  it('ignores a 401 for a request of an earlier sign-in that had the same token', async () => {
    const answer = deferred<Response>();
    const t = setup({ fetch: () => answer.promise });
    t.session.signIn(tokenResponse('same-token'));

    const oldRequest = t.orders.listOrders(query);
    await vi.waitFor(() => expect(t.fetchImpl).toHaveBeenCalledTimes(1));
    t.session.signOut();
    t.session.signIn(tokenResponse('same-token', otherUser));
    answer.resolve(problem(401, 'UNAUTHENTICATED'));

    await expect(oldRequest).rejects.toBeInstanceOf(ApiProblemError);
    expect(t.session.getState()).toEqual({ status: 'signed-in', user: otherUser, persisted: true });
  });

  it('still ends the current sign-in on its own 401 with that token', async () => {
    const t = setup({ fetch: async () => problem(401, 'UNAUTHENTICATED') });
    t.session.signIn(tokenResponse('same-token'));
    t.session.signOut();
    t.session.signIn(tokenResponse('same-token', otherUser));

    await t.orders.listOrders(query).catch(() => undefined);

    expect(t.authorization()).toBe('Bearer same-token');
    expect(t.session.getState()).toMatchObject({ status: 'signed-out', reason: 'expired' });
  });
});

describe('lifecycle', () => {
  it('dispose during restore cancels it; start resumes with a new request', async () => {
    const first = deferred<Response>();
    const t = setup({ stored: valid(), fetch: () => first.promise });
    const started = t.session.start();
    await vi.waitFor(() => expect(t.fetchImpl).toHaveBeenCalledTimes(1));

    t.session.dispose();
    first.resolve(json(user));
    await started;

    expect(t.fetchImpl.mock.calls[0]![1]!.signal?.aborted).toBe(true);
    expect(t.session.getState()).toEqual({ status: 'restoring' });
    expect(t.timers.delays()).toEqual([]);

    t.respond(async () => json(otherUser));
    await t.session.start();
    expect(t.fetchImpl).toHaveBeenCalledTimes(2);
    expect(t.session.getState()).toEqual({ status: 'signed-in', user: otherUser, persisted: true });
  });

  it('dispose stops the expiry timer; start sets it again for the remaining time', () => {
    const t = setup();
    t.session.signIn(tokenResponse('token-a', user, 60));
    expect(t.timers.delays()).toEqual([60_000]);

    t.session.dispose();
    expect(t.timers.delays()).toEqual([]);

    t.advance(20_000);
    void t.session.start();
    expect(t.timers.delays()).toEqual([40_000]);
    expect(t.session.getState()).toEqual({ status: 'signed-in', user, persisted: true });
  });

  it('start after dispose ends a session that expired meanwhile', () => {
    const t = setup();
    t.session.signIn(tokenResponse('token-a', user, 60));
    t.session.dispose();
    t.advance(60_000);

    void t.session.start();

    expect(t.session.getState()).toMatchObject({ status: 'signed-out', reason: 'expired' });
  });

  it('keeps subscribers after dispose', () => {
    const t = setup();
    t.session.signIn(tokenResponse('token-a'));
    t.session.dispose();
    t.states.length = 0;

    t.session.signOut();

    expect(t.states).toEqual([{ status: 'signed-out', reason: 'signed-out', returnTo: null }]);
  });
});

describe('restore failures', () => {
  it('signs out from restore-failed and clears the kept token', async () => {
    const t = setup({ stored: valid(), fetch: () => Promise.reject(new TypeError('Failed to fetch')) });
    await t.session.start();
    expect(t.session.getState().status).toBe('restore-failed');

    t.session.signOut();
    await t.session.retry();

    expect(t.session.getState()).toEqual({ status: 'signed-out', reason: 'signed-out', returnTo: null });
    expect(t.tokens.current()).toBeNull();
    expect(t.session.getAccessToken()).toBeNull();
    expect(t.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('handles a loader that throws synchronously like a failed request', async () => {
    const failure = new TypeError('loader failed');
    const t = setup({
      stored: valid(),
      loadCurrentUser: () => {
        throw failure;
      },
    });

    await expect(t.session.start()).resolves.toBeUndefined();

    expect(t.session.getState()).toEqual({ status: 'restore-failed', error: failure });
    expect(t.tokens.current()).toEqual(valid());
  });
});
