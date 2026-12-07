import { describe, expect, it, vi } from 'vitest';
import { InvalidCredentialsError } from '../api/authService';
import { ApiProblemError } from '../api/errors';
import { createHttpAuthService } from '../api/httpAuthService';
import { createHttpOrdersService } from '../api/httpOrdersService';
import type { ListOrdersQuery, TokenResponse, User } from '../api/types';
import { protectedHttpOptions } from './protectedHttpOptions';
import { createSession, SessionExpiredError, type SessionState } from './session';
import type { StoredToken, TokenStore } from './tokenStore';

// The clients of the shell (`createServices`) with the real session and HTTP adapters. The clock
// and the timers are controlled by the test; the network answers from a script.

const T0 = 1_700_000_000_000;
const QUERY: ListOrdersQuery = { status: 'PENDING', sort: 'createdAt', page: 1, size: 50 };
const EMPTY_PAGE = { items: [], page: { number: 1, size: 50, totalItems: 0, totalPages: 0 } };

function userFor(username: string): User {
  return { id: `00000000-0000-4000-8000-${username.padStart(12, '0').slice(-12)}`, username, fullName: username, role: 'CHEF', permissions: [], active: true, createdAt: '2026-11-01T09:00:00Z' };
}

function tokenFor(username: string, expiresIn = 60): TokenResponse {
  return { accessToken: `token-${username}`, tokenType: 'Bearer', expiresIn, user: userFor(username) };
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

function setup() {
  let clock = T0;
  let stored: StoredToken | null = null;
  const tokenStore: TokenStore = {
    read: () => stored,
    write: (token) => {
      stored = token;
      return true;
    },
    clear: () => {
      stored = null;
    },
  };
  const answers: Array<(response: Response) => void> = [];
  const fetchImpl = vi.fn<typeof fetch>(() => new Promise<Response>((resolve) => answers.push(resolve)));
  const session = createSession({
    tokenStore,
    loadCurrentUser: () => Promise.reject(new Error('not used')),
    now: () => clock,
    getCurrentPath: () => '#/chef/kitchen',
    // The idle expiry timer never fires by itself here: only requests see the clock.
    timers: { setTimeout: () => 0, clearTimeout: () => undefined },
  });
  const clientOptions = { baseUrl: '/v1', ...protectedHttpOptions(session), fetchImpl };
  const orders = createHttpOrdersService(clientOptions);
  const auth = createHttpAuthService(clientOptions);
  const states: SessionState[] = [];
  session.subscribe(() => states.push(session.getState()));
  const authorization = (call: number) => new Headers(fetchImpl.mock.calls[call]![1]!.headers).get('Authorization');
  return { session, orders, auth, fetchImpl, answers, states, authorization, advance: (ms: number) => (clock += ms) };
}

describe('protected requests never leave without a token', () => {
  it('rejects a request before sign-in without sending it', async () => {
    const { orders, fetchImpl, states } = setup();
    await expect(orders.listOrders(QUERY)).rejects.toBeInstanceOf(SessionExpiredError);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(states).toEqual([]);
  });

  it('rejects a request after sign-out without sending it', async () => {
    const { session, orders, fetchImpl } = setup();
    session.signIn(tokenFor('chef01'));
    session.signOut();

    await expect(orders.listOrders(QUERY)).rejects.toBeInstanceOf(SessionExpiredError);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(session.getState()).toEqual({ status: 'signed-out', reason: 'signed-out', returnTo: null });
  });

  it('sends none of a concurrent group once the token has expired, and ends the session once', async () => {
    const { session, orders, fetchImpl, states, advance } = setup();
    session.signIn(tokenFor('chef01', 60));
    states.length = 0;
    advance(61_000);

    // Like one kitchen poll: three requests started in the same step. The first one finds the
    // token expired and ends the session; the other two find no token at all.
    const results = await Promise.allSettled([orders.listOrders(QUERY), orders.listOrders(QUERY), orders.listOrders(QUERY)]);

    expect(results.map((result) => result.status === 'rejected' && result.reason instanceof SessionExpiredError)).toEqual([true, true, true]);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(states).toEqual([{ status: 'signed-out', reason: 'expired', returnTo: '/chef/kitchen' }]);
  });

  it('sends the current token while signed in, and a 403 keeps the session', async () => {
    const { session, orders, answers, authorization } = setup();
    session.signIn(tokenFor('chef01'));

    const request = orders.listOrders(QUERY);
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    answers[0]!(problem(403, 'FORBIDDEN'));

    await expect(request).rejects.toMatchObject({ status: 403 });
    expect(authorization(0)).toBe('Bearer token-chef01');
    expect(session.getState()).toMatchObject({ status: 'signed-in', user: { username: 'chef01' } });
  });

  it('ignores a 401 for a request of an earlier sign-in', async () => {
    const { session, orders, answers } = setup();
    session.signIn(tokenFor('chef01'));
    const old = orders.listOrders(QUERY);
    await vi.waitFor(() => expect(answers).toHaveLength(1));

    session.signOut();
    session.signIn(tokenFor('chef02'));
    answers[0]!(problem(401, 'UNAUTHENTICATED'));

    await expect(old).rejects.toBeInstanceOf(ApiProblemError);
    expect(session.getState()).toMatchObject({ status: 'signed-in', user: { username: 'chef02' } });

    const current = orders.listOrders(QUERY);
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]!(json(EMPTY_PAGE));
    await expect(current).resolves.toEqual(EMPTY_PAGE);
  });

  it('leaves login alone: it is sent without a token while signed out, and its 401 is a form error', async () => {
    const { session, auth, answers, authorization, states } = setup();

    const wrong = auth.login({ username: 'chef01', password: 'wrong-password' });
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    answers[0]!(problem(401, 'INVALID_CREDENTIALS'));
    await expect(wrong).rejects.toBeInstanceOf(InvalidCredentialsError);

    const right = auth.login({ username: 'chef01', password: 'S3cure-Passw0rd' });
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]!(json(tokenFor('chef01')));
    await expect(right).resolves.toMatchObject({ accessToken: 'token-chef01' });

    expect([authorization(0), authorization(1)]).toEqual([null, null]);
    expect(states).toEqual([]);
    expect(session.getState()).toEqual({ status: 'signed-out', reason: 'none', returnTo: null });
  });
});
