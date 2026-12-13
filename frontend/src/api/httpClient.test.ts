import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProblemError, NetworkError } from './errors';
import { createHttpClient, type UnauthorizedEvent } from './httpClient';

// Controlled fetch responses only; these tests don't use a running backend.

function problemResponse(status: number, code: string) {
  return new Response(JSON.stringify({ type: 'about:blank', title: code, status, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

function client(response: () => Promise<Response>, token: string | null = 'jwt-abc') {
  const fetchImpl = vi.fn<typeof fetch>(() => response());
  const onUnauthorized = vi.fn<(event: UnauthorizedEvent) => void>();
  const http = createHttpClient({ baseUrl: '/v1', getAccessToken: () => token, onUnauthorized, fetchImpl });
  return { http, fetchImpl, onUnauthorized };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createHttpClient onUnauthorized', () => {
  it('reports a 401 with the token that was sent, then throws the same error without retrying', async () => {
    const { http, fetchImpl, onUnauthorized } = client(async () => problemResponse(401, 'UNAUTHENTICATED'));

    const error = await http
      .request('/orders/o-1/status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
        body: '{"status":"PREPARING"}',
      })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiProblemError);
    expect((error as ApiProblemError).status).toBe(401);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledWith({ token: 'jwt-abc', error });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('hands back the request context read when the request was sent, not when it was answered', async () => {
    let current = 'sign-in-1';
    let answer!: (response: Response) => void;
    const fetchImpl = vi.fn<typeof fetch>(() => new Promise<Response>((resolve) => (answer = resolve)));
    const onUnauthorized = vi.fn<(event: UnauthorizedEvent) => void>();
    const http = createHttpClient({
      baseUrl: '/v1',
      getAccessToken: () => 'jwt-abc',
      getRequestContext: () => current,
      onUnauthorized,
      fetchImpl,
    });

    const request = http.request('/orders', { method: 'GET' }).catch(() => undefined);
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    current = 'sign-in-2';
    answer(problemResponse(401, 'UNAUTHENTICATED'));
    await request;

    expect(onUnauthorized).toHaveBeenCalledWith(expect.objectContaining({ token: 'jwt-abc', context: 'sign-in-1' }));
  });

  it('reports a 401 for a request sent without a token as token null', async () => {
    const { http, onUnauthorized } = client(async () => problemResponse(401, 'UNAUTHENTICATED'), null);
    await http.request('/auth/me', { method: 'GET' }).catch(() => undefined);
    expect(onUnauthorized).toHaveBeenCalledWith(expect.objectContaining({ token: null }));
  });

  it.each([
    ['403', () => Promise.resolve(problemResponse(403, 'FORBIDDEN'))],
    ['500', () => Promise.resolve(problemResponse(500, 'INTERNAL_ERROR'))],
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('does not call it for %s', async (_case, response) => {
    const { http, onUnauthorized } = client(response);
    await http.request('/orders', { method: 'GET' }).catch(() => undefined);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('keeps the request error when the handler throws, and reports the handler error', async () => {
    const reportError = vi.fn();
    vi.stubGlobal('reportError', reportError);
    const handlerError = new Error('handler failed');
    const fetchImpl = vi.fn<typeof fetch>(async () => problemResponse(401, 'UNAUTHENTICATED'));
    const http = createHttpClient({
      baseUrl: '/v1',
      getAccessToken: () => 'jwt-abc',
      onUnauthorized: () => {
        throw handlerError;
      },
      fetchImpl,
    });

    const error = await http.request('/orders', { method: 'GET' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiProblemError);
    expect((error as ApiProblemError).status).toBe(401);
    expect(reportError).toHaveBeenCalledWith(handlerError);
  });

  it('sends nothing when the token provider throws, and throws its error', async () => {
    const expired = new Error('expired');
    const fetchImpl = vi.fn<typeof fetch>();
    const http = createHttpClient({
      baseUrl: '/v1',
      getAccessToken: () => {
        throw expired;
      },
      fetchImpl,
    });

    await expect(http.request('/orders', { method: 'GET' })).rejects.toBe(expired);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('still classifies other failures as before', async () => {
    const { http } = client(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(http.request('/orders', { method: 'GET' })).rejects.toBeInstanceOf(NetworkError);
  });
});
