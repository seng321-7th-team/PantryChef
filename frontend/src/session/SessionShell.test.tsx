import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { figmaSampleOrders } from '../api/mock/sampleOrders';
import type { Role, TokenResponse, User } from '../api/types';
import { attemptStorageKey, writeAttempt } from '../features/waiter/unresolvedAttemptStorage';
import { InvalidTokenResponseError, TOKEN_STORAGE_KEY } from './tokenStore';

// The app in http mode with the real session, sign-in screen, auth and orders clients and
// sessionStorage. Only the network is replaced: `fetch` answers from a script. These tests don't
// show that a real backend (#144) answers the same way.

const HTTP_ENV = { VITE_ORDERS_MODE: 'http', VITE_API_BASE_URL: '/v1' };

function userFor(role: Role, username: string, fullName: string): User {
  return { id: `00000000-0000-4000-8000-${username.padStart(12, '0').slice(-12)}`, username, fullName, role, permissions: [], active: true, createdAt: '2026-11-01T09:00:00Z' };
}

const waiter = userFor('WAITER', 'waiter01', 'Demo Waiter');
const chef = userFor('CHEF', 'chef01', 'Demo Chef');
const manager = userFor('MANAGER', 'manager01', 'Demo Manager');

function tokenFor(user: User, expiresIn = 3600): TokenResponse {
  return { accessToken: `token-${user.username}`, tokenType: 'Bearer', expiresIn, user };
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

const EMPTY_ORDER_PAGE = { items: [], page: { number: 1, size: 50, totalItems: 0, totalPages: 0 } };

type Handler = (method: string, path: string, authorization: string | null) => Response | Promise<Response>;

/** `GET /menu-items` with no dishes: what New order loads after a waiter signs in. */
const EMPTY_MENU = { items: [], page: { number: 1, size: 100, totalItems: 0, totalPages: 0 } };

/**
 * Renders the app at `hash` with a scripted network, and records every request. `strict` wraps it
 * in React StrictMode, which mounts, cleans up and mounts again.
 */
function renderApp(hash: string, handle: Handler, { strict = false }: { strict?: boolean } = {}) {
  window.location.hash = hash;
  const calls: Array<{ method: string; path: string; authorization: string | null; signal: AbortSignal | null }> = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input, init = {}) => {
    const method = init.method ?? 'GET';
    const path = String(input).replace(/^\/v1/, '').split('?')[0]!;
    const authorization = new Headers(init.headers).get('Authorization');
    calls.push({ method, path, authorization, signal: init.signal ?? null });
    return handle(method, path, authorization);
  });
  const app = <App env={HTTP_ENV} fetchImpl={fetchImpl} />;
  const view = render(strict ? <StrictMode>{app}</StrictMode> : app);
  return { ...view, calls, fetchImpl };
}

function storeToken(accessToken: string, expiresAt = Date.now() + 3_600_000) {
  window.sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify({ accessToken, expiresAt }));
}

function storedToken(): unknown {
  const raw = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  return raw === null ? null : JSON.parse(raw);
}

async function signIn(username: string, password = 'S3cure-Passw0rd') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Username'), username);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

const noAlerts = { items: [], generatedAt: '2026-12-17T10:00:00Z' };

function unexpected(method: string, path: string): never {
  throw new Error(`unexpected request ${method} ${path}`);
}

/**
 * Tests that use these helpers control time explicitly: only `setTimeout`, `clearTimeout` and `Date` are fake and
 * the clock moves only when a test moves it, so the kitchen poll (20 s) and the session expiry
 * timer fire exactly when a test says so, however long the run takes. Requests are answered by
 * the script; `until` lets answered requests, React updates and timers that are already due run
 * until a condition holds.
 */
function useControlledClock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
}

async function until(check: () => boolean, what: string) {
  for (let round = 0; round < 100; round += 1) {
    if (check()) return;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
  throw new Error(`Still waiting for ${what}`);
}

function signInNow(username: string) {
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: username } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'S3cure-Passw0rd' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.location.hash = '';
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.sessionStorage.clear();
});

describe('signing in', () => {
  it('shows the sign-in screen without a stored token and sends nothing', () => {
    const { fetchImpl } = renderApp('#/', unexpected);

    expect(screen.getByLabelText('Username')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(document.title).toBe('PantryChef – Sign in');
  });

  it('signs in, stores only the token and its expiry, and opens the role start page', async () => {
    const { calls } = renderApp('#/', (method, path) => {
      if (method === 'POST' && path === '/auth/login') return json(tokenFor(waiter));
      if (method === 'GET' && path === '/menu-items') return json(EMPTY_MENU);
      if (method === 'GET' && path === '/orders') return json(EMPTY_ORDER_PAGE);
      return unexpected(method, path);
    });

    await signIn('waiter01');

    expect(await screen.findByRole('navigation', { name: 'Waiter menu' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/waiter/new-order');
    expect(screen.getByText('Demo Waiter')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(Object.keys(storedToken() as object).sort()).toEqual(['accessToken', 'expiresAt']);
    // New order, the waiter's start page, loads its menu with the new token.
    expect(await screen.findByText('No dishes on the menu right now.')).toBeInTheDocument();
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/auth/login', authorization: null });
    // Then the menu and My open orders (both lists), all with the new token.
    expect(calls.slice(1).map((call) => `${call.method} ${call.path} ${call.authorization}`).sort()).toEqual([
      'GET /menu-items Bearer token-waiter01',
      'GET /orders Bearer token-waiter01',
      'GET /orders Bearer token-waiter01',
    ]);
  });

  it.each([
    ['manager01', manager, '#/manager/inventory', 'Manager menu'],
    ['waiter01', waiter, '#/waiter/new-order', 'Waiter menu'],
  ])('after sign-in as %s, opens the linked page only if the role may see it', async (_name, user, expectedHash, menu) => {
    renderApp('#/manager/inventory', (method, path) => (path === '/auth/login' ? json(tokenFor(user)) : unexpected(method, path)));

    await signIn(user.username);

    expect(await screen.findByRole('navigation', { name: menu })).toBeInTheDocument();
    expect(window.location.hash).toBe(expectedHash);
    expect(screen.queryByText("This screen isn't available for your role.")).toBeNull();
  });
});

describe('an unusable sign-in answer', () => {
  it('shows "Sign-in failed", keeps the form usable and signs in on the next valid answer', async () => {
    useControlledClock();
    const password = 'S3cure-Passw0rd';
    const reported: unknown[] = [];
    vi.spyOn(window, 'reportError').mockImplementation((error) => reported.push(error));
    const consoleSpies = (['error', 'warn', 'log', 'info'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => undefined),
    );
    let attempt = 0;
    const { calls } = renderApp('#/', (method, path) => {
      if (method === 'GET' && path === '/menu-items') return json(EMPTY_MENU);
      if (method === 'GET' && path === '/orders') return json(EMPTY_ORDER_PAGE);
      if (method !== 'POST' || path !== '/auth/login') return unexpected(method, path);
      attempt += 1;
      // expiresIn 0 passes the login adapter, but the session rejects it (InvalidTokenResponseError).
      return json(attempt === 1 ? tokenFor(waiter, 0) : tokenFor(waiter));
    });

    signInNow('waiter01');
    await until(() => screen.queryByText('Sign-in failed.') !== null, 'the sign-in failure alert');

    expect(screen.getByText('Sign-in failed.').closest('[role="alert"]')).not.toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    expect(storedToken()).toBeNull();
    // The form left its pending state and can be used again.
    const button = screen.getByRole('button', { name: 'Sign in' });
    expect(button).not.toHaveAttribute('aria-disabled');
    expect(screen.getByLabelText('Username')).not.toHaveAttribute('readonly');
    expect(screen.getByLabelText('Password')).not.toHaveAttribute('readonly');

    expect(reported).toHaveLength(1);
    expect(reported[0]).toBeInstanceOf(InvalidTokenResponseError);
    const logged = [
      ...reported.map((error) => `${String(error)} ${JSON.stringify(error)}`),
      ...consoleSpies.flatMap((spy) => spy.mock.calls.map((args) => args.map(String).join(' '))),
    ].join(' | ');
    expect(logged).not.toContain(password);
    expect(logged).not.toContain('token-waiter01');

    signInNow('waiter01');
    await until(() => screen.queryByRole('navigation', { name: 'Waiter menu' }) !== null, 'the waiter menu');

    expect(screen.queryByText('Sign-in failed.')).toBeNull();
    expect(screen.getByText('Demo Waiter')).toBeInTheDocument();
    expect(storedToken()).toMatchObject({ accessToken: 'token-waiter01' });
    expect(reported).toHaveLength(1);
    // Two sign-ins; New order may already have asked for its menu, never before the second one.
    expect(calls.filter((call) => call.path !== '/menu-items' && call.path !== '/orders')).toEqual([
      expect.objectContaining({ method: 'POST', path: '/auth/login', authorization: null }),
      expect.objectContaining({ method: 'POST', path: '/auth/login', authorization: null }),
    ]);
    expect(calls.slice(0, 2).map((call) => call.path)).toEqual(['/auth/login', '/auth/login']);
  });
});

describe('restoring a stored token', () => {
  it('shows a checking state, then the page, using the stored token for GET /auth/me', async () => {
    storeToken('stored-token');
    let answer!: (response: Response) => void;
    const { calls } = renderApp('#/waiter/orders', (method, path) => {
      if (path === '/auth/me') return new Promise<Response>((resolve) => (answer = resolve));
      return path === '/orders' ? json(EMPTY_ORDER_PAGE) : unexpected(method, path);
    });

    expect(screen.getByText('Checking your session…')).toBeInTheDocument();
    await waitFor(() => expect(calls).toHaveLength(1));
    answer(json(waiter));

    // The waiter's Orders screen reads the list only after the session check.
    expect(await screen.findByText('You have no active orders, and none ready or cancelled today.')).toBeInTheDocument();
    expect(calls[0]).toMatchObject({ method: 'GET', path: '/auth/me', authorization: 'Bearer stored-token' });
  });

  it("keeps the token when the session can't be checked, and Retry checks it again", async () => {
    storeToken('stored-token');
    let attempt = 0;
    renderApp('#/manager/inventory', (method, path) => {
      if (path !== '/auth/me') return unexpected(method, path);
      attempt += 1;
      return attempt === 1 ? problem(503, 'SERVICE_UNAVAILABLE') : json(manager);
    });

    expect(await screen.findByText("Your session couldn't be checked.")).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(storedToken()).toMatchObject({ accessToken: 'stored-token' });

    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('navigation', { name: 'Manager menu' })).toBeInTheDocument();
    expect(attempt).toBe(2);
  });

  it("leaves a session that can't be checked with Sign in again, and clears the token", async () => {
    storeToken('stored-token');
    renderApp('#/', (method, path) => (path === '/auth/me' ? problem(500, 'INTERNAL_ERROR') : unexpected(method, path)));

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign in again' }));

    expect(screen.getByLabelText('Username')).toBeInTheDocument();
    expect(screen.queryByText('Your session has expired.')).toBeNull();
    expect(storedToken()).toBeNull();
  });

  it('shows the expired message when GET /auth/me answers 401', async () => {
    storeToken('old-token');
    renderApp('#/manager/inventory', (method, path) => (path === '/auth/me' ? problem(401, 'UNAUTHENTICATED') : unexpected(method, path)));

    expect(await screen.findByText('Your session has expired.')).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toBeInTheDocument();
    expect(storedToken()).toBeNull();
  });
});

describe('while signed in', () => {
  it('a 401 on a protected request ends the session, and signing in again returns to the same page', async () => {
    storeToken('stored-token');
    let signedInAgain = false;
    const { calls } = renderApp('#/chef/kitchen', (method, path) => {
      if (path === '/auth/me') return json(chef);
      if (path === '/auth/login') {
        signedInAgain = true;
        return json(tokenFor(chef));
      }
      if (path === '/orders') return signedInAgain ? json(EMPTY_ORDER_PAGE) : problem(401, 'UNAUTHENTICATED');
      return unexpected(method, path);
    });

    expect(await screen.findByText('Your session has expired.')).toBeInTheDocument();
    expect(window.location.hash).toBe('#/chef/kitchen');
    expect(storedToken()).toBeNull();
    expect(calls.find((call) => call.path === '/orders')?.authorization).toBe('Bearer stored-token');

    await signIn('chef01');

    expect(await screen.findByRole('navigation', { name: 'Chef menu' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/chef/kitchen');
    await waitFor(() =>
      expect(calls.some((call) => call.path === '/orders' && call.authorization === 'Bearer token-chef01')).toBe(true),
    );
  });

  it("blocks a direct link to another role's screen and offers the user's start page", async () => {
    storeToken('stored-token');
    renderApp('#/manager/inventory', (method, path) => (path === '/auth/me' ? json(waiter) : unexpected(method, path)));

    expect(await screen.findByText("This screen isn't available for your role.")).toBeInTheDocument();
    expect(screen.queryByText('This screen is not connected to the API yet.')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Manager menu' })).toBeNull();
    expect(within(screen.getByRole('navigation', { name: 'Waiter menu' })).getAllByRole('link')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Go to your start page' })).toHaveAttribute('href', '#/waiter/new-order');
  });

  it('opens the start page from the start address', async () => {
    storeToken('stored-token');
    renderApp('#/', (method, path) => (path === '/auth/me' ? json(manager) : unexpected(method, path)));

    await waitFor(() => expect(window.location.hash).toBe('#/manager/inventory'));
    expect(await screen.findByRole('navigation', { name: 'Manager menu' })).toBeInTheDocument();
  });

  it('signs out: clears the token, shows the sign-in screen and forgets the page', async () => {
    storeToken('stored-token');
    renderApp('#/waiter/orders', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (path === '/auth/login') return json(tokenFor(manager));
      if (path === '/orders') return json(EMPTY_ORDER_PAGE);
      return unexpected(method, path);
    });

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(screen.getByLabelText('Username')).toBeInTheDocument();
    expect(screen.queryByText('Your session has expired.')).toBeNull();
    expect(storedToken()).toBeNull();
    expect(window.location.hash).toBe('#/');

    // The next user starts on their own start page, not on the previous user's page.
    await signIn('manager01');
    await waitFor(() => expect(window.location.hash).toBe('#/manager/inventory'));
  });
});

describe('lifecycle', () => {
  it('cancels a running restore when the app is closed', async () => {
    storeToken('stored-token');
    const { calls, unmount } = renderApp('#/', (method, path) =>
      path === '/auth/me' ? new Promise<Response>(() => undefined) : unexpected(method, path),
    );
    await waitFor(() => expect(calls).toHaveLength(1));

    unmount();

    expect(calls[0]?.signal?.aborted).toBe(true);
  });

  it('ends an idle session when its token expires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    storeToken('stored-token', Date.now() + 60_000);
    renderApp('#/waiter/new-order', (method, path) => (path === '/auth/me' ? json(waiter) : unexpected(method, path)));
    await screen.findByRole('navigation', { name: 'Waiter menu' });

    act(() => {
      vi.advanceTimersByTime(61_000);
    });

    expect(await screen.findByText('Your session has expired.')).toBeInTheDocument();
    expect(storedToken()).toBeNull();
  });

  it('stops the expiry timer when the app is closed, and keeps the token for the next start', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    storeToken('stored-token', Date.now() + 60_000);
    const { unmount } = renderApp('#/waiter/new-order', (method, path) => (path === '/auth/me' ? json(waiter) : unexpected(method, path)));
    await screen.findByRole('navigation', { name: 'Waiter menu' });

    unmount();
    vi.advanceTimersByTime(120_000);

    expect(storedToken()).toMatchObject({ accessToken: 'stored-token' });
  });
});

describe('React StrictMode (mount, clean up, mount again)', () => {
  it('ends the restore signed in with one active GET /auth/me; the first one is cancelled', async () => {
    storeToken('stored-token');
    const { calls } = renderApp('#/manager/inventory', (method, path) => (path === '/auth/me' ? json(manager) : unexpected(method, path)), {
      strict: true,
    });

    expect(await screen.findByRole('navigation', { name: 'Manager menu' })).toBeInTheDocument();
    const restores = calls.filter((call) => call.path === '/auth/me');
    expect(restores.filter((call) => call.signal?.aborted !== true)).toHaveLength(1);
    expect(restores.slice(0, -1).every((call) => call.signal?.aborted === true)).toBe(true);
  });

  it('keeps the idle expiry working, and closing the app stops it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const waiterOnly: Handler = (method, path) => (path === '/auth/me' ? json(waiter) : unexpected(method, path));

    storeToken('first-token', Date.now() + 60_000);
    const first = renderApp('#/waiter/new-order', waiterOnly, { strict: true });
    await screen.findByRole('navigation', { name: 'Waiter menu' });
    act(() => {
      vi.advanceTimersByTime(61_000);
    });
    expect(await screen.findByText('Your session has expired.')).toBeInTheDocument();
    first.unmount();

    storeToken('second-token', Date.now() + 60_000);
    const second = renderApp('#/waiter/new-order', waiterOnly, { strict: true });
    await screen.findByRole('navigation', { name: 'Waiter menu' });
    second.unmount();
    vi.advanceTimersByTime(120_000);
    expect(storedToken()).toMatchObject({ accessToken: 'second-token' });
  });
});

describe('late answers after the session ended', () => {
  const secondChef = userFor('CHEF', 'chef02', 'Second Chef');
  const chefs: Record<string, User> = { chef01: chef, chef02: secondChef };

  function orderPage() {
    const items = figmaSampleOrders();
    return { items, page: { number: 1, size: 50, totalItems: items.length, totalPages: 1 } };
  }

  /** The response, and a flag that turns true once the client has read its body. */
  function tracked(response: Response) {
    const marker = { read: false };
    const readJson = response.json.bind(response);
    response.json = () => {
      marker.read = true;
      return readJson();
    };
    return { response, marker };
  }

  const ordersWith = <T extends { path: string; authorization: string | null }>(calls: T[], authorization: string | null) =>
    calls.filter((call) => call.path === '/orders' && call.authorization === authorization);

  it("ignores A's late orders after A signs out and B signs in; B's requests use B's token", async () => {
    useControlledClock();
    storeToken('chef01-token');
    const oldAnswers: Array<(response: Response) => void> = [];
    const { calls } = renderApp('#/chef/kitchen', (method, path, authorization) => {
      if (path === '/auth/me') return json(chef);
      if (path === '/auth/login') return json(tokenFor(secondChef));
      if (path === '/orders' && authorization === 'Bearer chef01-token') {
        return new Promise<Response>((resolve) => oldAnswers.push(resolve));
      }
      if (path === '/orders' && authorization === 'Bearer token-chef02') return json(EMPTY_ORDER_PAGE);
      return unexpected(method, path);
    });
    await until(() => oldAnswers.length === 3, "A's three kitchen requests");
    expect(screen.getByRole('navigation', { name: 'Chef menu' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    signInNow('chef02');
    await until(() => screen.queryByText('No orders to prepare') !== null, "B's empty board");
    expect(screen.getByText('Second Chef')).toBeInTheDocument();

    // A's kitchen requests answer only now, with A's orders.
    const late = oldAnswers.map(() => tracked(json(orderPage())));
    oldAnswers.forEach((answer, i) => answer(late[i]!.response));
    await until(() => late.every(({ marker }) => marker.read), "A's late answers to be read");
    await until(() => true, 'React updates');

    expect(screen.queryByText(/^#1040/)).toBeNull();
    expect(screen.getByText('No orders to prepare')).toBeInTheDocument();
    expect(screen.getByText('Second Chef')).toBeInTheDocument();
    expect(calls.filter((call) => call.path === '/orders').map((call) => call.authorization)).toEqual([
      ...Array<string>(3).fill('Bearer chef01-token'),
      ...Array<string>(3).fill('Bearer token-chef02'),
    ]);
    // Leaving the board cancelled A's requests.
    expect(ordersWith(calls, 'Bearer chef01-token').every((call) => call.signal?.aborted === true)).toBe(true);
  });

  it.each([
    ['the same user', 'chef01'],
    ['a different user', 'chef02'],
  ])('after expiry, old successes and old 401s do not reach the new session of %s', async (_who, username) => {
    useControlledClock();
    storeToken('chef01-token', Date.now() + 60_000);
    const oldAnswers: Array<(response: Response) => void> = [];
    const { calls } = renderApp('#/chef/kitchen', (method, path, authorization) => {
      if (path === '/auth/me') return json(chef);
      if (path === '/auth/login') return json(tokenFor(chefs[username]!));
      if (path === '/orders' && authorization === 'Bearer chef01-token') {
        return new Promise<Response>((resolve) => oldAnswers.push(resolve));
      }
      if (path === '/orders' && authorization === `Bearer token-${username}`) return json(EMPTY_ORDER_PAGE);
      return unexpected(method, path);
    });
    await until(() => oldAnswers.length === 3, 'the first session\'s kitchen requests');

    // The expiry timer fires exactly at expiresAt.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByText('Your session has expired.')).toBeInTheDocument();
    expect(window.location.hash).toBe('#/chef/kitchen');
    expect(storedToken()).toBeNull();

    signInNow(username);
    await until(() => screen.queryByText('No orders to prepare') !== null, 'the new session\'s board');
    expect(screen.getByRole('navigation', { name: 'Chef menu' })).toBeInTheDocument();
    expect(screen.queryByText('Your session has expired.')).toBeNull();
    expect(window.location.hash).toBe('#/chef/kitchen');
    expect(ordersWith(calls, `Bearer token-${username}`)).toHaveLength(3);

    // The earlier session's requests answer now: two with orders, one with 401.
    const late = [tracked(json(orderPage())), tracked(problem(401, 'UNAUTHENTICATED')), tracked(json(orderPage()))];
    oldAnswers.forEach((answer, i) => answer(late[i]!.response));
    await until(() => late.every(({ marker }) => marker.read), 'the late answers to be read');
    await until(() => true, 'React updates');

    expect(screen.queryByText('Your session has expired.')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Chef menu' })).toBeInTheDocument();
    expect(screen.getByText(chefs[username]!.fullName)).toBeInTheDocument();
    expect(screen.queryByText(/^#1040/)).toBeNull();
    expect(screen.getByText('No orders to prepare')).toBeInTheDocument();
    expect(storedToken()).toMatchObject({ accessToken: `token-${username}` });
    expect(calls.filter((call) => call.path === '/orders')).toHaveLength(6);
  });

  it('sends no poll request once the token has expired, and signing in again recovers the board', async () => {
    useControlledClock();
    const start = Date.now();
    storeToken('chef01-token', start + 60_000);
    const { calls } = renderApp('#/chef/kitchen', (method, path, authorization) => {
      if (path === '/auth/me') return json(chef);
      if (path === '/auth/login') return json(tokenFor(chef));
      if (path === '/orders' && authorization !== null) return json(EMPTY_ORDER_PAGE);
      return unexpected(method, path);
    });
    await until(() => screen.queryByText('No orders to prepare') !== null, 'the first board');
    expect(ordersWith(calls, 'Bearer chef01-token')).toHaveLength(3);

    // The device slept: the clock passed expiresAt, but no timer has fired yet (moving the clock
    // keeps the timers' remaining delays). The next poll, 20 s later, is the first to notice.
    vi.setSystemTime(start + 61_000);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });

    expect(screen.getByText('Your session has expired.')).toBeInTheDocument();
    expect(calls.filter((call) => call.path === '/orders')).toHaveLength(3);
    expect(storedToken()).toBeNull();
    expect(window.location.hash).toBe('#/chef/kitchen');

    signInNow('chef01');
    await until(() => ordersWith(calls, 'Bearer token-chef01').length === 3, 'the new session\'s kitchen requests');
    await until(() => screen.queryByText('No orders to prepare') !== null, 'the board after signing in again');
    expect(screen.getByRole('navigation', { name: 'Chef menu' })).toBeInTheDocument();
    expect(ordersWith(calls, null)).toEqual([]);
    expect(calls.filter((call) => call.path === '/orders')).toHaveLength(6);
  });

  it('offers no Sign in again while a Retry runs, so a late restore answer cannot meet a newer sign-in', async () => {
    // The session itself ignores a restore that finishes after sign-out (session.test.ts); this
    // checks that the screen does not offer that race while a Retry is running.
    storeToken('stored-token');
    let attempt = 0;
    let answerRetry!: (response: Response) => void;
    renderApp('#/manager/inventory', (method, path) => {
      if (path !== '/auth/me') return unexpected(method, path);
      attempt += 1;
      return attempt === 1 ? problem(503, 'SERVICE_UNAVAILABLE') : new Promise<Response>((resolve) => (answerRetry = resolve));
    });

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Retry' }));

    expect(screen.getByText('Checking your session…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in again' })).toBeNull();
    await waitFor(() => expect(attempt).toBe(2));
    answerRetry(json(manager));
    expect(await screen.findByRole('navigation', { name: 'Manager menu' })).toBeInTheDocument();
  });
});

describe('a different user after sign-out', () => {
  it('ignores a late 401 from the previous session and shows nothing of the previous user', async () => {
    storeToken('chef-token');
    let answerOldRequest!: (response: Response) => void;
    let oldAnswerRead = false;
    const { calls } = renderApp('#/chef/kitchen', (method, path, authorization) => {
      if (path === '/auth/me') return json(chef);
      if (path === '/auth/login') return json(tokenFor(waiter));
      if (path === '/orders' && authorization === 'Bearer chef-token') {
        return new Promise<Response>((resolve) => (answerOldRequest = resolve));
      }
      return unexpected(method, path);
    });
    await screen.findByRole('navigation', { name: 'Chef menu' });
    await waitFor(() => expect(calls.some((call) => call.path === '/orders')).toBe(true));

    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));
    await signIn('waiter01');
    expect(await screen.findByRole('navigation', { name: 'Waiter menu' })).toBeInTheDocument();

    // The chef's kitchen request answers 401 only now. It was sent with the earlier sign-in, so the
    // waiter's session must stay. The answer is read through json(), which marks when it was handled.
    const late = problem(401, 'UNAUTHENTICATED');
    const readJson = late.json.bind(late);
    late.json = () => {
      oldAnswerRead = true;
      return readJson();
    };
    await act(async () => {
      answerOldRequest(late);
    });
    await waitFor(() => expect(oldAnswerRead).toBe(true));
    await act(async () => undefined);

    expect(screen.queryByText('Your session has expired.')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Waiter menu' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Chef menu' })).toBeNull();
    expect(screen.getByText('Demo Waiter')).toBeInTheDocument();
    expect(storedToken()).toMatchObject({ accessToken: 'token-waiter01' });
  });
});

describe('Staff permissions in http mode (#258)', () => {
  const staffPage = { items: [waiter], page: { number: 1, size: 20, totalItems: 1, totalPages: 1 } };

  it('lists Staff permissions in the manager menu and reads GET /users with the session token', async () => {
    storeToken('stored-token');
    const { calls } = renderApp('#/manager/staff', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (path === '/users') return json(staffPage);
      return unexpected(method, path);
    });

    expect(await screen.findByRole('rowheader', { name: waiter.fullName })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Manager menu' })).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Inventory',
      'Recipes',
      'Orders & audit',
      'Staff permissions',
    ]);
    expect(calls.map((call) => [call.method, call.path, call.authorization])).toEqual([
      ['GET', '/auth/me', 'Bearer stored-token'],
      ['GET', '/users', 'Bearer stored-token'],
    ]);
  });

  it('does not read the accounts for a waiter who opens the address', async () => {
    storeToken('stored-token');
    const { calls } = renderApp('#/manager/staff', (method, path) => (path === '/auth/me' ? json(waiter) : unexpected(method, path)));

    expect(await screen.findByText('You are signed in as Waiter.', { exact: false })).toBeInTheDocument();
    expect(calls.map((call) => call.path)).toEqual(['/auth/me']);
  });
});

describe('Inventory in http mode (#135)', () => {
  const emptyPage = { items: [], page: { number: 1, size: 50, totalItems: 0, totalPages: 0 } };

  it('reads GET /inventory with the session token', async () => {
    storeToken('stored-token');
    const { calls } = renderApp('#/manager/inventory', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (path === '/inventory') return json(emptyPage);
      if (path === '/inventory/low-stock-alerts') return json(noAlerts);
      return unexpected(method, path);
    });

    expect(await screen.findByText('No ingredients yet.')).toBeInTheDocument();
    expect(calls.map((call) => [call.method, call.path, call.authorization])).toEqual([
      ['GET', '/auth/me', 'Bearer stored-token'],
      ['GET', '/inventory', 'Bearer stored-token'],
      ['GET', '/inventory/low-stock-alerts', 'Bearer stored-token'],
    ]);
  });

  it('ends the session when GET /inventory answers 401', async () => {
    storeToken('stored-token');
    renderApp('#/manager/inventory', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (path === '/inventory') return problem(401, 'UNAUTHENTICATED');
      return unexpected(method, path);
    });

    expect(await screen.findByText('Your session has expired.')).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toBeInTheDocument();
    expect(storedToken()).toBeNull();
  });
});

describe('Recipes in http mode (#135)', () => {
  const soupId = '00000000-0000-4000-8000-000000000101';
  const soup = {
    menuItemId: soupId,
    menuItemName: 'Tomato Soup',
    version: 1,
    current: true,
    lines: [{ ingredientId: '00000000-0000-4000-8000-000000000001', ingredientName: 'Tomato', unit: 'g', quantity: 300 }],
    updatedAt: '2026-12-07T09:00:00Z',
  };
  const pageOf = (items: unknown[], size: number) => ({ items, page: { number: 1, size, totalItems: items.length, totalPages: 1 } });
  const soupItem = { id: soupId, name: 'Tomato Soup', price: 120, active: true, availablePortions: 3, createdAt: soup.updatedAt, updatedAt: soup.updatedAt };

  it('reads GET /recipes, the first recipe and its versions with the session token', async () => {
    storeToken('stored-token');
    const { calls } = renderApp('#/manager/recipes', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (path === '/recipes') return json(pageOf([soup], 50));
      if (path === '/menu-items') return json(pageOf([soupItem], 100));
      if (path === `/recipes/${soupId}`) return json(soup);
      if (path === `/recipes/${soupId}/versions`) return json(pageOf([soup], 20));
      return unexpected(method, path);
    });

    expect(await screen.findByRole('rowheader', { name: 'Tomato' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit recipe' })).toBeEnabled();
    expect(await screen.findByText('120.00 TRY')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit details' })).toBeEnabled();
    expect(calls.map((call) => [call.method, call.path, call.authorization])).toEqual([
      ['GET', '/auth/me', 'Bearer stored-token'],
      ['GET', '/recipes', 'Bearer stored-token'],
      ['GET', '/menu-items', 'Bearer stored-token'],
      ['GET', `/recipes/${soupId}`, 'Bearer stored-token'],
      ['GET', `/recipes/${soupId}/versions`, 'Bearer stored-token'],
    ]);
  });

  it('opens New menu item at #/manager/recipes/new with Recipes selected and posts the item with the session token', async () => {
    storeToken('stored-token');
    const rice = { ...soup.lines[0]!, ingredientName: 'Rice' };
    const stockRow = {
      ingredientId: rice.ingredientId,
      ingredientName: 'Rice',
      ingredientActive: true,
      unit: 'g',
      onHand: 1000,
      reserved: 0,
      available: 1000,
      lowStockThreshold: 0,
      lowStock: false,
      updatedAt: '2026-12-10T09:00:00Z',
    };
    const created = { id: soupId, name: 'Rice Bowl', price: 90, active: true, availablePortions: 10, createdAt: soup.updatedAt, updatedAt: soup.updatedAt };
    const { calls } = renderApp('#/manager/recipes/new', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (path === '/inventory') return json(pageOf([stockRow], 100));
      if (method === 'POST' && path === '/menu-items') return json(created, 201);
      if (path === `/recipes/${soupId}`) return json({ ...soup, menuItemName: 'Rice Bowl', lines: [rice] });
      return unexpected(method, path);
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'New menu item' })).toBeInTheDocument();
    expect(document.title).toBe('PantryChef – New menu item');
    const recipesLink = within(screen.getByRole('navigation', { name: 'Manager menu' })).getByRole('link', { name: 'Recipes' });
    expect(recipesLink).toHaveAttribute('aria-current', 'page');

    const user = userEvent.setup();
    await screen.findByRole('option', { name: 'Rice (g)' });
    await user.type(screen.getByLabelText('Name *'), 'Rice Bowl');
    await user.type(screen.getByLabelText('Price (TRY) *'), '90');
    await user.selectOptions(screen.getByLabelText('Ingredient 1'), rice.ingredientId);
    await user.type(screen.getByLabelText('Quantity per portion'), '300');
    await user.click(screen.getByRole('button', { name: 'Create menu item' }));

    expect(await screen.findByRole('heading', { name: 'Initial recipe - v1' })).toBeInTheDocument();
    expect(calls.map((call) => [call.method, call.path, call.authorization])).toEqual([
      ['GET', '/auth/me', 'Bearer stored-token'],
      ['GET', '/inventory', 'Bearer stored-token'],
      ['POST', '/menu-items', 'Bearer stored-token'],
      ['GET', `/recipes/${soupId}`, 'Bearer stored-token'],
    ]);
  });

  it('ends the session when GET /recipes answers 401', async () => {
    storeToken('stored-token');
    renderApp('#/manager/recipes', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (path === '/recipes') return problem(401, 'UNAUTHENTICATED');
      return unexpected(method, path);
    });

    expect(await screen.findByText('Your session has expired.')).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toBeInTheDocument();
    expect(storedToken()).toBeNull();
  });
});

describe('Orders & audit in http mode (#135)', () => {
  it('reads GET /audit-logs and both order groups with the session token', async () => {
    storeToken('stored-token');
    const emptyPage = { items: [], page: { number: 1, size: 20, totalItems: 0, totalPages: 0 } };
    const { calls } = renderApp('#/manager/orders', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (path === '/audit-logs') return json(emptyPage);
      if (path === '/orders') return json(EMPTY_ORDER_PAGE);
      return unexpected(method, path);
    });

    expect(await screen.findByText('No audit entries yet.')).toBeInTheDocument();
    expect(await screen.findByText('No active orders, and no orders ready or cancelled today.')).toBeInTheDocument();
    expect(screen.queryByText('This list is not connected to the API yet.')).toBeNull();
    const sorted = calls.map((call) => [call.method, call.path, call.authorization]).sort();
    expect(sorted).toEqual([
      ['GET', '/audit-logs', 'Bearer stored-token'],
      ['GET', '/auth/me', 'Bearer stored-token'],
      ['GET', '/orders', 'Bearer stored-token'],
      ['GET', '/orders', 'Bearer stored-token'],
    ]);
  });
});

describe('New ingredient in http mode (#135)', () => {
  const emptyStock = { items: [], page: { number: 1, size: 50, totalItems: 0, totalPages: 0 } };
  const basil = {
    ingredientId: '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a51',
    ingredientName: 'Basil',
    ingredientActive: true,
    unit: 'g',
    onHand: 0,
    reserved: 0,
    available: 0,
    lowStockThreshold: 50,
    lowStock: true,
    updatedAt: '2026-12-08T09:00:00Z',
  };
  const createdBasil = {
    id: basil.ingredientId,
    name: 'Basil',
    unit: 'g',
    lowStockThreshold: 50,
    active: true,
    createdAt: '2026-12-08T09:00:00Z',
    updatedAt: '2026-12-08T09:00:00Z',
  };

  async function createBasil(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: '+ New ingredient' }));
    const dialog = document.querySelector('dialog')!;
    await user.type(within(dialog).getByLabelText('Name'), ' Basil ');
    await user.type(within(dialog).getByLabelText(/^Low-stock threshold/), '50');
    await user.click(within(dialog).getByRole('button', { name: 'Create ingredient' }));
    return dialog;
  }

  it('sends POST /ingredients with the session token and loads the stock levels again', async () => {
    storeToken('stored-token');
    let created = false;
    const { calls, fetchImpl } = renderApp('#/manager/inventory', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (method === 'GET' && path === '/inventory') {
        return json(created ? { items: [basil], page: { number: 1, size: 50, totalItems: 1, totalPages: 1 } } : emptyStock);
      }
      if (method === 'POST' && path === '/ingredients') {
        created = true;
        return json(createdBasil, 201);
      }
      if (path === '/inventory/low-stock-alerts') return json(noAlerts);
      return unexpected(method, path);
    });
    const user = userEvent.setup();
    expect(await screen.findByText('No ingredients yet.')).toBeInTheDocument();

    await createBasil(user);

    expect(await screen.findByText('Basil created. It starts with 0 stock.')).toBeInTheDocument();
    expect(await within(screen.getByRole('region', { name: 'Stock' })).findByRole('rowheader', { name: 'Basil' })).toBeInTheDocument();
    expect(calls.map((call) => [call.method, call.path, call.authorization])).toEqual([
      ['GET', '/auth/me', 'Bearer stored-token'],
      ['GET', '/inventory', 'Bearer stored-token'],
      ['GET', '/inventory/low-stock-alerts', 'Bearer stored-token'],
      ['POST', '/ingredients', 'Bearer stored-token'],
      ['GET', '/inventory', 'Bearer stored-token'],
      ['GET', '/inventory/low-stock-alerts', 'Bearer stored-token'],
    ]);
    const post = fetchImpl.mock.calls.find(([, init]) => init?.method === 'POST')!;
    expect(JSON.parse(String(post[1]?.body))).toEqual({ name: ' Basil ', unit: 'g', lowStockThreshold: 50 });
  });

  it('shows a 409 name conflict under Name and keeps the dialog open', async () => {
    storeToken('stored-token');
    renderApp('#/manager/inventory', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (method === 'GET' && path === '/inventory') return json(emptyStock);
      if (method === 'POST' && path === '/ingredients') return problem(409, 'DUPLICATE_RESOURCE');
      return unexpected(method, path);
    });
    const user = userEvent.setup();

    const dialog = await createBasil(user);

    const name = within(dialog).getByLabelText('Name');
    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    expect(name).toHaveAccessibleDescription(expect.stringContaining('An ingredient with this name already exists.'));
    expect(name).toHaveValue(' Basil ');
    expect(dialog).toHaveAttribute('open');
  });

  it('ends the session when POST /ingredients answers 401', async () => {
    storeToken('stored-token');
    renderApp('#/manager/inventory', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (method === 'GET' && path === '/inventory') return json(emptyStock);
      if (method === 'POST' && path === '/ingredients') return problem(401, 'UNAUTHENTICATED');
      return unexpected(method, path);
    });

    await createBasil(userEvent.setup());

    expect(await screen.findByText('Your session has expired.')).toBeInTheDocument();
    expect(storedToken()).toBeNull();
  });
});

describe('Edit recipe in http mode (#135)', () => {
  const soupId = '00000000-0000-4000-8000-000000000101';
  const tomato = '00000000-0000-4000-8000-000000000001';
  const v1 = {
    menuItemId: soupId,
    menuItemName: 'Tomato Soup',
    version: 1,
    current: true,
    lines: [{ ingredientId: tomato, ingredientName: 'Tomato', unit: 'g', quantity: 300 }],
    updatedAt: '2026-12-07T09:00:00Z',
  };
  const v2 = { ...v1, version: 2, lines: [{ ...v1.lines[0]!, quantity: 250 }], updatedAt: '2026-12-08T09:00:00Z' };
  const pageOf = (items: unknown[], size: number) => ({ items, page: { number: 1, size, totalItems: items.length, totalPages: 1 } });
  const tomatoStock = {
    ingredientId: tomato,
    ingredientName: 'Tomato',
    ingredientActive: true,
    unit: 'g',
    onHand: 1000,
    reserved: 0,
    available: 1000,
    lowStockThreshold: 0,
    lowStock: false,
    updatedAt: '2026-12-08T09:00:00Z',
  };

  it('publishes with PUT /recipes/{menuItemId} and the session token, then reads the recipe and versions again', async () => {
    storeToken('stored-token');
    let published = false;
    const { calls, fetchImpl } = renderApp('#/manager/recipes', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (method === 'GET' && path === '/recipes') return json(pageOf([published ? v2 : v1], 50));
      if (method === 'GET' && path === `/recipes/${soupId}`) return json(published ? v2 : v1);
      if (method === 'GET' && path === `/recipes/${soupId}/versions`) return json(pageOf(published ? [v2, { ...v1, current: false }] : [v1], 20));
      if (method === 'GET' && path === '/inventory') return json(pageOf([tomatoStock], 100));
      if (method === 'GET' && path === '/menu-items') {
        return json(pageOf([{ id: soupId, name: 'Tomato Soup', price: 120, active: true, availablePortions: 3, createdAt: v1.updatedAt, updatedAt: v1.updatedAt }], 100));
      }
      if (method === 'PUT' && path === `/recipes/${soupId}`) {
        published = true;
        return json(v2);
      }
      return unexpected(method, path);
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Edit recipe' }));
    const dialog = document.querySelector('dialog')!;
    await within(dialog).findByRole('option', { name: 'Tomato (g)' });
    const quantity = within(dialog).getByRole('spinbutton', { name: /^Quantity per portion/ });
    await user.clear(quantity);
    await user.type(quantity, '250');
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));

    expect(await screen.findByText('Version 2 published. New orders use it.')).toBeInTheDocument();
    expect(await screen.findByText('Current: v2')).toBeInTheDocument();
    const put = fetchImpl.mock.calls.find(([, init]) => init?.method === 'PUT')!;
    expect(JSON.parse(String(put[1]?.body))).toEqual({ lines: [{ ingredientId: tomato, quantity: 250 }] });
    const afterPut = calls.slice(calls.findIndex((call) => call.method === 'PUT'));
    expect(afterPut[0]).toMatchObject({ method: 'PUT', path: `/recipes/${soupId}`, authorization: 'Bearer stored-token' });
    expect(afterPut.slice(1).map((call) => call.path).sort()).toEqual(['/menu-items', '/recipes', `/recipes/${soupId}`, `/recipes/${soupId}/versions`].sort());
  });
});

describe('New order in http mode (#156)', () => {
  const soupId = '00000000-0000-4000-8000-000000000301';
  const menuPage = {
    items: [
      {
        id: soupId,
        name: 'Tomato Soup',
        price: 80,
        active: true,
        availablePortions: 3,
        createdAt: '2026-11-01T09:00:00Z',
        updatedAt: '2026-11-01T09:00:00Z',
      },
    ],
    page: { number: 1, size: 100, totalItems: 1, totalPages: 1 },
  };

  it('loads the menu, sends POST /orders with the token and a key, keeps an unclear order for the user and deletes it on Sign out anyway', async () => {
    storeToken('stored-token');
    const { calls, fetchImpl } = renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (method === 'GET' && path === '/menu-items') return json(menuPage);
      if (method === 'GET' && path === '/orders') return json(EMPTY_ORDER_PAGE);
      // No answer: the result of the send is unknown.
      if (method === 'POST' && path === '/orders') return Promise.reject(new TypeError('Failed to fetch'));
      return unexpected(method, path);
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Add Tomato Soup' }));
    await user.click(screen.getByRole('button', { name: 'Send to kitchen' }));
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();

    const post = fetchImpl.mock.calls.find(([, init]) => init?.method === 'POST')!;
    const headers = new Headers(post[1]?.headers);
    expect(headers.get('Authorization')).toBe('Bearer stored-token');
    expect(headers.get('Idempotency-Key')).toMatch(/.{8,}/);
    expect(JSON.parse(String(post[1]?.body))).toEqual({ items: [{ menuItemId: soupId, quantity: 1 }] });
    // My open orders reads GET /orders too; the send is the only POST.
    expect(calls.filter((call) => !(call.method === 'GET' && call.path === '/orders')).map((call) => [call.method, call.path])).toEqual([
      ['GET', '/auth/me'],
      ['GET', '/menu-items'],
      ['POST', '/orders'],
    ]);
    // Kept for this user (setUser after the restored session), with the key that was sent.
    const stored = JSON.parse(window.sessionStorage.getItem(attemptStorageKey(waiter.id))!) as { key: string };
    expect(stored.key).toBe(headers.get('Idempotency-Key'));

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    const warning = screen.getByRole('alertdialog', { name: 'Sign out with an unconfirmed order?' });
    await user.click(within(warning).getByRole('button', { name: 'Sign out anyway' }));
    expect(await screen.findByLabelText('Username')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(window.sessionStorage.getItem(attemptStorageKey(waiter.id))).toBeNull();
    expect(storedToken()).toBeNull();
  });

  /** A waiter with an unclear send: no answer to POST /orders. */
  async function unclearSend() {
    storeToken('stored-token');
    const result = renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (method === 'GET' && path === '/menu-items') return json(menuPage);
      if (method === 'GET' && path === '/orders') return json(EMPTY_ORDER_PAGE);
      if (method === 'POST' && path === '/orders') return Promise.reject(new TypeError('Failed to fetch'));
      return unexpected(method, path);
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add Tomato Soup' }));
    await user.type(screen.getByRole('textbox', { name: /Table/ }), 'T7');
    await user.click(screen.getByRole('button', { name: 'Send to kitchen' }));
    await screen.findByRole('button', { name: 'Retry' });
    return { ...result, user };
  }

  it('warns before signing out with an unclear order; Stay keeps the session and the order', async () => {
    const { user, calls } = await unclearSend();
    const signOutButton = screen.getByRole('button', { name: 'Sign out' });
    await user.click(signOutButton);

    const warning = screen.getByRole('alertdialog', { name: 'Sign out with an unconfirmed order?' });
    expect(warning).toHaveAccessibleDescription(
      "Your last order isn't confirmed. It may already have reached the kitchen. If you sign out, the order is removed from this device and Retry is lost.",
    );
    expect(within(warning).getByRole('button', { name: 'Stay' })).toHaveFocus();

    await user.click(within(warning).getByRole('button', { name: 'Stay' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(signOutButton).toHaveFocus();
    expect(storedToken()).toMatchObject({ accessToken: 'stored-token' });
    expect(window.sessionStorage.getItem(attemptStorageKey(waiter.id))).not.toBeNull();
    const order = screen.getByRole('complementary', { name: 'Current order' });
    expect(within(order).getByRole('textbox', { name: /Table/ })).toHaveValue('T7');
    expect(within(order).getByText('Tomato Soup')).toBeInTheDocument();
    expect(within(order).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    // Nothing was sent again or signed out.
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
  });

  it('treats a dialog closed by the browser (Escape) as Stay', async () => {
    const { user } = await unclearSend();
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    const warning = screen.getByRole<HTMLDialogElement>('alertdialog');
    act(() => warning.close());
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Waiter menu' })).toBeInTheDocument();
    expect(window.sessionStorage.getItem(attemptStorageKey(waiter.id))).not.toBeNull();
  });

  it('warns while the order is still being sent', async () => {
    storeToken('stored-token');
    renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (method === 'GET' && path === '/menu-items') return json(menuPage);
      if (method === 'GET' && path === '/orders') return json(EMPTY_ORDER_PAGE);
      if (method === 'POST' && path === '/orders') return new Promise<Response>(() => undefined);
      return unexpected(method, path);
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add Tomato Soup' }));
    await user.click(screen.getByRole('button', { name: 'Send to kitchen' }));
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByRole('alertdialog', { name: 'Sign out with an unconfirmed order?' })).toBeInTheDocument();
    expect(storedToken()).toMatchObject({ accessToken: 'stored-token' });
  });

  it('signs out at once when no order is being sent or unclear', async () => {
    storeToken('stored-token');
    renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (method === 'GET' && path === '/menu-items') return json(menuPage);
      if (method === 'GET' && path === '/orders') return json(EMPTY_ORDER_PAGE);
      return unexpected(method, path);
    });
    const user = userEvent.setup();
    // A draft that was never sent doesn't count.
    await user.click(await screen.findByRole('button', { name: 'Add Tomato Soup' }));
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(await screen.findByLabelText('Username')).toBeInTheDocument();
    expect(storedToken()).toBeNull();
  });

  it('keeps the unclear order, without a warning, when the session expires while the warning is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    storeToken('stored-token', Date.now() + 60_000);
    renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (path === '/auth/login') return json(tokenFor(waiter));
      if (method === 'GET' && path === '/menu-items') return json(menuPage);
      if (method === 'GET' && path === '/orders') return json(EMPTY_ORDER_PAGE);
      if (method === 'POST' && path === '/orders') return Promise.reject(new TypeError('Failed to fetch'));
      return unexpected(method, path);
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Add Tomato Soup' }));
    await user.click(screen.getByRole('button', { name: 'Send to kitchen' }));
    await screen.findByRole('button', { name: 'Retry' });
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(61_000);
    });

    expect(await screen.findByText('Your session has expired.')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    // Hidden, not deleted (#156 retention policy).
    expect(window.sessionStorage.getItem(attemptStorageKey(waiter.id))).not.toBeNull();

    // Signing in again brings the order back, and the warning doesn't reopen by itself.
    signInNow('waiter01');
    const order = await screen.findByRole('complementary', { name: 'Current order' });
    expect(await within(order).findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it("shows the user's own unclear order again after the session is restored", async () => {
    storeToken('stored-token');
    writeAttempt(window.sessionStorage, {
      userId: waiter.id,
      key: 'kept-key-0001',
      body: { tableLabel: 'T3', items: [{ menuItemId: soupId, quantity: 2 }] },
      firstAttemptAt: Date.now(),
    });
    renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (method === 'GET' && path === '/menu-items') return json(menuPage);
      if (method === 'GET' && path === '/orders') return json(EMPTY_ORDER_PAGE);
      return unexpected(method, path);
    });

    const order = await screen.findByRole('complementary', { name: 'Current order' });
    expect(await within(order).findByRole('alert')).toHaveTextContent("We couldn't confirm the order.");
    expect(within(order).getByRole('textbox', { name: /Table/ })).toHaveValue('T3');
    expect(await within(order).findByText('Tomato Soup')).toBeInTheDocument();
    expect(within(order).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('hides the unclear order, but keeps it, when another user signs in on the same tab', async () => {
    storeToken('stored-token');
    writeAttempt(window.sessionStorage, {
      userId: waiter.id,
      key: 'kept-key-0002',
      body: { items: [{ menuItemId: soupId, quantity: 1 }] },
      firstAttemptAt: Date.now(),
    });
    const otherWaiter = userFor('WAITER', 'waiter02', 'Other Waiter');
    renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(otherWaiter);
      if (method === 'GET' && path === '/menu-items') return json(menuPage);
      if (method === 'GET' && path === '/orders') return json(EMPTY_ORDER_PAGE);
      return unexpected(method, path);
    });

    const order = await screen.findByRole('complementary', { name: 'Current order' });
    await screen.findByRole('list', { name: 'Menu' });
    expect(within(order).queryByRole('alert')).toBeNull();
    expect(within(order).getByText('Add dishes from the menu.')).toBeInTheDocument();
    expect(window.sessionStorage.getItem(attemptStorageKey(waiter.id))).not.toBeNull();
  });
});

describe('Edit ingredient and Deactivate in http mode (#135)', () => {
  const rice = {
    ingredientId: '9b2e4d10-1c3a-4f5e-8a7b-0c1d2e3f4a52',
    ingredientName: 'Rice',
    ingredientActive: true,
    unit: 'g',
    onHand: 0,
    reserved: 0,
    available: 0,
    lowStockThreshold: 500,
    lowStock: true,
    updatedAt: '2026-12-10T09:00:00Z',
  };
  const stock = (item: typeof rice) => ({ items: [item], page: { number: 1, size: 50, totalItems: 1, totalPages: 1 } });
  const ingredient = (overrides: Record<string, unknown> = {}) => ({
    id: rice.ingredientId,
    name: 'Rice',
    unit: 'g',
    lowStockThreshold: 500,
    active: true,
    createdAt: '2026-12-10T09:00:00Z',
    updatedAt: '2026-12-10T09:00:00Z',
    ...overrides,
  });
  const problem = (status: number, code: string) =>
    new Response(JSON.stringify({ type: 'about:blank', title: code, status, code, detail: `Answered ${status}.` }), {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    });

  async function openEdit(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Edit ingredient: Rice' }));
    return screen.getByRole('dialog', { name: 'Edit ingredient: Rice' });
  }

  it('sends PUT /ingredients/{id} with the session token and the full body, then reads the stock levels again', async () => {
    storeToken('stored-token');
    let saved = false;
    const { calls, fetchImpl } = renderApp('#/manager/inventory', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (method === 'GET' && path === '/inventory') return json(stock(saved ? { ...rice, lowStockThreshold: 800 } : rice));
      if (method === 'PUT' && path === `/ingredients/${rice.ingredientId}`) {
        saved = true;
        return json(ingredient({ lowStockThreshold: 800 }));
      }
      if (path === '/inventory/low-stock-alerts') return json(noAlerts);
      return unexpected(method, path);
    });
    const user = userEvent.setup();
    const dialog = await openEdit(user);
    await user.clear(within(dialog).getByLabelText(/^Low-stock threshold/));
    await user.type(within(dialog).getByLabelText(/^Low-stock threshold/), '800');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Changes to Rice saved.')).toBeInTheDocument();
    expect(calls.map((call) => [call.method, call.path, call.authorization])).toEqual([
      ['GET', '/auth/me', 'Bearer stored-token'],
      ['GET', '/inventory', 'Bearer stored-token'],
      ['GET', '/inventory/low-stock-alerts', 'Bearer stored-token'],
      ['PUT', `/ingredients/${rice.ingredientId}`, 'Bearer stored-token'],
      ['GET', '/inventory', 'Bearer stored-token'],
      ['GET', '/inventory/low-stock-alerts', 'Bearer stored-token'],
    ]);
    const put = fetchImpl.mock.calls.find(([, init]) => init?.method === 'PUT')!;
    expect(JSON.parse(String(put[1]?.body))).toEqual({ name: 'Rice', unit: 'g', lowStockThreshold: 800, active: true });
  });

  it('keeps the session on a 403 and shows it in the form', async () => {
    storeToken('stored-token');
    renderApp('#/manager/inventory', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (method === 'GET' && path === '/inventory') return json(stock(rice));
      if (method === 'PUT') return problem(403, 'FORBIDDEN');
      return unexpected(method, path);
    });
    const user = userEvent.setup();
    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Code: FORBIDDEN');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(storedToken()).toMatchObject({ accessToken: 'stored-token' });
  });

  it('ends the session when DELETE /ingredients/{id} answers 401', async () => {
    storeToken('stored-token');
    renderApp('#/manager/inventory', (method, path) => {
      if (path === '/auth/me') return json(manager);
      if (method === 'GET' && path === '/inventory') return json(stock(rice));
      if (method === 'DELETE') return problem(401, 'UNAUTHENTICATED');
      return unexpected(method, path);
    });
    const user = userEvent.setup();
    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate ingredient' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deactivate' }));

    expect(await screen.findByText('Your session has expired.')).toBeInTheDocument();
    expect(storedToken()).toBeNull();
  });
});

describe('My open orders in http mode (#156)', () => {
  const waiter2 = userFor('WAITER', 'waiter02', 'Second Waiter');
  const ownOrder = (user: User, orderNumber: number) => ({
    ...figmaSampleOrders()[0]!,
    id: `00000000-0000-4000-8000-${String(orderNumber).padStart(12, '0')}`,
    orderNumber,
    status: 'PENDING' as const,
    createdBy: { id: user.id, username: user.username, fullName: user.fullName },
  });
  const pageOf = (items: unknown[]) => ({ items, page: { number: 1, size: 50, totalItems: items.length, totalPages: items.length ? 1 : 0 } });
  const myOrders = () => screen.queryByRole('list', { name: 'My open orders' });

  it("shows the signed-in waiter's own orders, read with createdBy and the session token", async () => {
    storeToken('stored-token');
    const { fetchImpl } = renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (method === 'GET' && path === '/menu-items') return json(EMPTY_MENU);
      if (method === 'GET' && path === '/orders') return json(pageOf([ownOrder(waiter, 801)]));
      return unexpected(method, path);
    });

    expect(await within(await screen.findByRole('list', { name: 'My open orders' })).findAllByText('#801')).not.toHaveLength(0);
    const orderCalls = fetchImpl.mock.calls.filter(([input]) => String(input).startsWith('/v1/orders'));
    expect(orderCalls).toHaveLength(2);
    for (const [input, init] of orderCalls) {
      expect(new URL(String(input), 'http://app.test').searchParams.get('createdBy')).toBe(waiter.id);
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer stored-token');
    }
  });

  it("never shows the previous waiter's orders after sign-out and another sign-in, also when the old answer comes late", async () => {
    let next = waiter;
    const heldForFirst: Array<() => void> = [];
    const heldForSecond: Array<() => void> = [];
    const { calls, fetchImpl } = renderApp('#/', (method, path, authorization) => {
      if (method === 'POST' && path === '/auth/login') return json(tokenFor(next));
      if (method === 'GET' && path === '/menu-items') return json(EMPTY_MENU);
      if (method === 'GET' && path === '/orders') {
        // Both waiters' order requests wait until the test answers them.
        const held = authorization === 'Bearer token-waiter01' ? heldForFirst : heldForSecond;
        const order = authorization === 'Bearer token-waiter01' ? ownOrder(waiter, 801) : ownOrder(waiter2, 802);
        return new Promise<Response>((resolve) => held.push(() => resolve(json(pageOf([order])))));
      }
      return unexpected(method, path);
    });

    await signIn('waiter01');
    await waitFor(() => expect(heldForFirst).toHaveLength(2));
    expect(screen.getByText('Loading your orders…')).toBeInTheDocument();

    // Sign-out with nothing unsettled: no warning, straight to the sign-in screen.
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByLabelText('Username');

    next = waiter2;
    await signIn('waiter02');
    expect(await screen.findByText('Second Waiter')).toBeInTheDocument();
    await waitFor(() => expect(heldForSecond).toHaveLength(2));

    // The first waiter's answers arrive late: they must not appear.
    await act(async () => heldForFirst.splice(0).forEach((release) => release()));
    expect(screen.queryByText('#801')).toBeNull();
    expect(screen.getByText('Loading your orders…')).toBeInTheDocument();

    await act(async () => heldForSecond.splice(0).forEach((release) => release()));
    await waitFor(() => expect(myOrders()).not.toBeNull());
    expect(within(myOrders()!).getAllByText('#802')).not.toHaveLength(0);
    expect(screen.queryByText('#801')).toBeNull();

    // Each waiter's order requests carry their own id and token; none of the first after sign-out.
    const orderRequests = fetchImpl.mock.calls.filter(([input]) => String(input).startsWith('/v1/orders'));
    const createdBy = (input: unknown) => new URL(String(input), 'http://app.test').searchParams.get('createdBy');
    const tokens = orderRequests.map(([input, init]) => `${createdBy(input)} ${new Headers(init?.headers).get('Authorization')}`);
    expect(tokens).toEqual([
      `${waiter.id} Bearer token-waiter01`,
      `${waiter.id} Bearer token-waiter01`,
      `${waiter2.id} Bearer token-waiter02`,
      `${waiter2.id} Bearer token-waiter02`,
    ]);
    const secondLogin = calls.findIndex((call, i) => i > 0 && call.path === '/auth/login');
    expect(calls.slice(secondLogin).some((call) => call.authorization === 'Bearer token-waiter01')).toBe(false);
  });
});

describe('Cancel from My open orders in http mode (#156)', () => {
  const lateWaiter: User = { ...userFor('WAITER', 'waiter03', 'Late Waiter'), permissions: ['ORDER_LATE_CANCEL'] };
  const own = (user: User, orderNumber: number, status: 'PENDING' | 'PREPARING') => ({
    ...figmaSampleOrders()[0]!,
    id: `00000000-0000-4000-8000-${String(orderNumber).padStart(12, '0')}`,
    orderNumber,
    status,
    createdBy: { id: user.id, username: user.username, fullName: user.fullName },
  });
  const pageOf = (items: unknown[]) => ({ items, page: { number: 1, size: 50, totalItems: items.length, totalPages: items.length ? 1 : 0 } });

  it('sends PATCH /orders/{id}/status with the token and an Idempotency-Key, then reads the list again', async () => {
    storeToken('stored-token');
    let cancelled = false;
    const pending = own(waiter, 801, 'PENDING');
    const { fetchImpl } = renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (method === 'GET' && path === '/menu-items') return json(EMPTY_MENU);
      if (method === 'GET' && path === '/orders') return json(pageOf(cancelled ? [] : [pending]));
      if (method === 'PATCH' && path === `/orders/${pending.id}/status`) {
        cancelled = true;
        return json({ ...pending, status: 'CANCELLED' });
      }
      return unexpected(method, path);
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Cancel order #801' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel order' }));

    expect(await screen.findByText('Order #801 cancelled.')).toBeInTheDocument();
    const patch = fetchImpl.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    const headers = new Headers(patch[1]?.headers);
    expect(headers.get('Authorization')).toBe('Bearer stored-token');
    expect(headers.get('Idempotency-Key')).toMatch(/.{8,}/);
    expect(JSON.parse(String(patch[1]?.body))).toEqual({ status: 'CANCELLED' });
    await waitFor(() => expect(screen.getByText('You have no open orders.')).toBeInTheDocument());
  });

  it('offers late cancel only when GET /auth/me lists ORDER_LATE_CANCEL', async () => {
    storeToken('stored-token');
    renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(lateWaiter);
      if (method === 'GET' && path === '/menu-items') return json(EMPTY_MENU);
      if (method === 'GET' && path === '/orders') return json(pageOf([own(lateWaiter, 802, 'PREPARING')]));
      return unexpected(method, path);
    });
    expect(await screen.findByRole('button', { name: 'Late cancel order #802' })).toBeInTheDocument();
  });

  it('asks a waiter without the permission to call a manager for a Preparing order', async () => {
    storeToken('stored-token');
    renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (method === 'GET' && path === '/menu-items') return json(EMPTY_MENU);
      if (method === 'GET' && path === '/orders') return json(pageOf([own(waiter, 803, 'PREPARING')]));
      return unexpected(method, path);
    });
    expect(await screen.findByText('Ask a manager to cancel')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel order #803/i })).toBeNull();
  });

  it('ends the session when the cancel answers 401', async () => {
    storeToken('stored-token');
    const pending = own(waiter, 804, 'PENDING');
    renderApp('#/waiter/new-order', (method, path) => {
      if (path === '/auth/me') return json(waiter);
      if (method === 'GET' && path === '/menu-items') return json(EMPTY_MENU);
      if (method === 'GET' && path === '/orders') return json(pageOf([pending]));
      if (method === 'PATCH') {
        return new Response(JSON.stringify({ type: 'about:blank', title: 'Unauthenticated', status: 401, code: 'UNAUTHENTICATED' }), {
          status: 401,
          headers: { 'Content-Type': 'application/problem+json' },
        });
      }
      return unexpected(method, path);
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Cancel order #804' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel order' }));

    expect(await screen.findByText('Your session has expired.')).toBeInTheDocument();
    expect(storedToken()).toBeNull();
  });
});
