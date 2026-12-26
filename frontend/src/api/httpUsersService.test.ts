import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, isUncertainOutcome, NetworkError, UnexpectedResponseError } from './errors';
import { createHttpUsersService } from './httpUsersService';
import type { User, UserPage } from './types';

// The HTTP adapter with scripted fetch answers; no API is called.

const waiter: User = {
  id: '00000000-0000-4000-8000-000000000402',
  username: 'waiter01',
  fullName: 'Demo Waiter',
  role: 'WAITER',
  permissions: [],
  active: true,
  createdAt: '2026-12-01T09:00:00Z',
};
const userPage: UserPage = { items: [waiter], page: { number: 1, size: 20, totalItems: 1, totalPages: 1 } };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problem(status: number, code: string) {
  return new Response(JSON.stringify({ type: 'about:blank', title: code, status, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

function setup(answer: () => Response) {
  const fetchImpl = vi.fn<typeof fetch>(async () => answer());
  const onUnauthorized = vi.fn();
  const service = createHttpUsersService({ baseUrl: '/v1', getAccessToken: () => 'jwt', onUnauthorized, fetchImpl });
  const sent = () => {
    const [input, init] = fetchImpl.mock.calls[0]!;
    return {
      url: String(input),
      method: init?.method,
      authorization: new Headers(init?.headers).get('Authorization'),
      body: init?.body === undefined ? undefined : (JSON.parse(String(init.body)) as unknown),
    };
  };
  return { service, onUnauthorized, sent };
}

describe('createHttpUsersService', () => {
  it('reads GET /users with page, size and the session token', async () => {
    const { service, sent } = setup(() => json(userPage));
    await expect(service.listUsers({ page: 1, size: 20 })).resolves.toEqual(userPage);
    expect(sent()).toEqual({ url: '/v1/users?page=1&size=20', method: 'GET', authorization: 'Bearer jwt', body: undefined });
  });

  it('sends the role and active filters, also active=false', async () => {
    const { service, sent } = setup(() => json(userPage));
    await service.listUsers({ page: 2, size: 20, role: 'WAITER', active: false });
    expect(sent().url).toBe('/v1/users?page=2&size=20&role=WAITER&active=false');
  });

  it.each([
    ['no page metadata', { items: [waiter] }],
    ['an account without its role', { ...userPage, items: [{ ...waiter, role: undefined }] }],
    ['an unknown permission', { ...userPage, items: [{ ...waiter, permissions: ['EVERYTHING'] }] }],
  ])('rejects a list with %s', async (_label, body) => {
    const { service } = setup(() => json(body));
    await expect(service.listUsers({ page: 1, size: 20 })).rejects.toBeInstanceOf(UnexpectedResponseError);
  });

  it('reads one account and rejects the answer of another one', async () => {
    const { service, sent } = setup(() => json(waiter));
    await expect(service.getUser(waiter.id)).resolves.toEqual(waiter);
    expect(sent().url).toBe(`/v1/users/${waiter.id}`);
    await expect(service.getUser('00000000-0000-4000-8000-000000000499')).rejects.toBeInstanceOf(UnexpectedResponseError);
  });

  it.each([
    ['the active status', { active: false }],
    ['the permissions, also an empty list', { permissions: [] }],
    ['both', { active: true, permissions: ['ORDER_LATE_CANCEL' as const] }],
  ])('sends PUT with only %s', async (_label, update) => {
    const { service, sent } = setup(() => json({ ...waiter, ...update }));
    await service.updateUser(waiter.id, { ...update, role: 'MANAGER' } as never);
    expect(sent()).toMatchObject({ url: `/v1/users/${waiter.id}`, method: 'PUT' });
    expect(sent().body).toEqual(update);
  });

  it('treats a 200 without the account as possibly saved', async () => {
    const { service } = setup(() => json({ ok: true }));
    const error = await service.updateUser(waiter.id, { active: false }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect(isUncertainOutcome(error)).toBe(true);
  });

  it.each(['CANNOT_DEACTIVATE_SELF', 'LAST_ACTIVE_MANAGER'])('passes 409 %s on as a definite rejection', async (code) => {
    const { service } = setup(() => problem(409, code));
    const error = await service.updateUser(waiter.id, { active: false }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect(error).toMatchObject({ status: 409, code });
    expect(isUncertainOutcome(error)).toBe(false);
  });

  it('reports 401 to the session and no answer as a network error', async () => {
    const { service, onUnauthorized } = setup(() => problem(401, 'UNAUTHENTICATED'));
    await expect(service.listUsers({ page: 1, size: 20 })).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalled();

    const offline = setup(() => {
      throw new TypeError('offline');
    });
    await expect(offline.service.getUser(waiter.id)).rejects.toBeInstanceOf(NetworkError);
  });
});
