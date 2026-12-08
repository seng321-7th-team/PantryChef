import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, NetworkError, RequestAbortedError, UnexpectedResponseError } from './errors';
import { createHttpMenuService } from './httpMenuService';

// Adapter tests with controlled fetch answers. They are not tests against a real backend.

const emptyPage = { items: [], page: { number: 1, size: 20, totalItems: 0, totalPages: 0 } };

function jsonResponse(body: unknown, status = 200, type = 'application/json') {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type } });
}

function setup(response: () => Promise<Response> = async () => jsonResponse(emptyPage), token: string | null = 'token-123') {
  const fetchImpl = vi.fn<typeof fetch>(() => response());
  const service = createHttpMenuService({ baseUrl: '/v1/', getAccessToken: () => token, fetchImpl });
  return { service, fetchImpl };
}

function requestOf(fetchImpl: ReturnType<typeof setup>['fetchImpl']) {
  const [url, init] = fetchImpl.mock.calls[0]!;
  return { url: String(url), init: init!, headers: new Headers(init!.headers) };
}

describe('createHttpMenuService', () => {
  it('lists menu items with GET, the query and a bearer token', async () => {
    const page = {
      items: [
        {
          id: '00000000-0000-4000-8000-000000000301',
          name: 'Menemen',
          price: 150,
          active: true,
          availablePortions: 47,
          createdAt: '2026-11-01T09:00:00Z',
          updatedAt: '2026-11-01T09:00:00Z',
        },
      ],
      page: { number: 2, size: 100, totalItems: 101, totalPages: 2 },
    };
    const { service, fetchImpl } = setup(async () => jsonResponse(page));
    const result = await service.listMenuItems({ page: 2, size: 100, active: true, search: 'çorba & salad' });

    const { url, init, headers } = requestOf(fetchImpl);
    expect(url).toBe('/v1/menu-items?page=2&size=100&active=true&search=%C3%A7orba+%26+salad');
    expect(new URL(url, 'http://x').searchParams.get('search')).toBe('çorba & salad');
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(headers.get('Authorization')).toBe('Bearer token-123');
    expect(headers.get('Accept')).toContain('application/problem+json');
    expect(result).toEqual(page);
  });

  it('leaves out parameters that are not set, and sends active=false as given', async () => {
    const { service, fetchImpl } = setup();
    await service.listMenuItems({});
    await service.listMenuItems({ active: false });
    expect(fetchImpl.mock.calls.map(([url]) => String(url))).toEqual(['/v1/menu-items', '/v1/menu-items?active=false']);
  });

  it('sends no Authorization header without a token', async () => {
    const { service, fetchImpl } = setup(undefined, null);
    await service.listMenuItems({ page: 1 });
    expect(requestOf(fetchImpl).headers.has('Authorization')).toBe(false);
  });

  it('passes Problem Details on, for example 400 VALIDATION_FAILED and 401', async () => {
    const invalid = {
      type: 'about:blank',
      title: 'Validation failed',
      status: 400,
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'size', message: 'must be at most 100' }],
    };
    const { service } = setup(async () => jsonResponse(invalid, 400, 'application/problem+json'));
    const error = await service.listMenuItems({ size: 101 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect((error as ApiProblemError).problem).toEqual(invalid);

    const unauthorized = { type: 'about:blank', title: 'Unauthenticated', status: 401, code: 'UNAUTHENTICATED' };
    const second = setup(async () => jsonResponse(unauthorized, 401, 'application/problem+json'));
    const error401 = await second.service.listMenuItems({}).catch((e: unknown) => e);
    expect((error401 as ApiProblemError).status).toBe(401);
    expect((error401 as ApiProblemError).code).toBe('UNAUTHENTICATED');
  });

  it.each([
    ['no answer', NetworkError, async (): Promise<Response> => { throw new TypeError('Failed to fetch'); }],
    ['503 without Problem Details', ApiProblemError, async () => new Response('busy', { status: 503, headers: { 'Content-Type': 'text/plain' } })],
    ['200 that is not JSON', UnexpectedResponseError, async () => new Response('{"items":', { status: 200, headers: { 'Content-Type': 'application/json' } })],
  ])('throws on %s', async (_name, type, response) => {
    const { service } = setup(response);
    const error = await service.listMenuItems({}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(type);
  });

  it('turns a cancelled request into RequestAbortedError', async () => {
    const controller = new AbortController();
    const { service } = setup(async () => {
      controller.abort();
      throw new DOMException('The operation was aborted.', 'AbortError');
    });
    await expect(service.listMenuItems({}, { signal: controller.signal })).rejects.toBeInstanceOf(RequestAbortedError);
  });
});
