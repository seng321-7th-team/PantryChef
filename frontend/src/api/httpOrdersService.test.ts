import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, isUncertainOutcome, NetworkError, RequestAbortedError, UnexpectedResponseError } from './errors';
import { createHttpOrdersService } from './httpOrdersService';

const emptyPage = { items: [], page: { number: 1, size: 100, totalItems: 0, totalPages: 0 } };

function jsonResponse(body: unknown, status = 200, type = 'application/json') {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type } });
}

function setup(token: string | null = 'token-123', response: () => Promise<Response> = async () => jsonResponse(emptyPage)) {
  const fetchImpl = vi.fn<typeof fetch>(() => response());
  const service = createHttpOrdersService({ baseUrl: '/v1/', getAccessToken: () => token, fetchImpl });
  return { service, fetchImpl };
}

function requestOf(fetchImpl: ReturnType<typeof setup>['fetchImpl']) {
  const [url, init] = fetchImpl.mock.calls[0]!;
  return { url: String(url), init: init!, headers: new Headers(init!.headers) };
}

describe('createHttpOrdersService', () => {
  it('lists orders with the board query and a bearer token', async () => {
    const { service, fetchImpl } = setup();
    await service.listOrders({ status: 'READY', sort: '-createdAt', page: 1, size: 100 });

    const { url, init, headers } = requestOf(fetchImpl);
    expect(url).toBe('/v1/orders?status=READY&sort=-createdAt&page=1&size=100');
    expect(init.method).toBe('GET');
    expect(headers.get('Authorization')).toBe('Bearer token-123');
    expect(headers.get('Accept')).toContain('application/problem+json');
  });

  it('sends a repeated status, createdBy and from', async () => {
    const { service, fetchImpl } = setup();
    await service.listOrders({
      status: ['PENDING', 'PREPARING', 'READY'],
      sort: '-createdAt',
      page: 1,
      size: 20,
      createdBy: '3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01',
      from: '2026-12-03T00:00:00Z',
    });

    const { url, init } = requestOf(fetchImpl);
    expect(url).toBe(
      '/v1/orders?status=PENDING&status=PREPARING&status=READY&sort=-createdAt&page=1&size=20' +
        '&createdBy=3f1c6a52-8d0e-4b8a-9c41-6f2b7e5d1a01&from=2026-12-03T00%3A00%3A00Z',
    );
    expect(new URL(url, 'http://x').searchParams.getAll('status')).toEqual(['PENDING', 'PREPARING', 'READY']);
    expect(init.method).toBe('GET');
  });

  it('rejects an empty status list without sending a request', async () => {
    const { service, fetchImpl } = setup();
    await expect(service.listOrders({ status: [], sort: '-createdAt', page: 1, size: 20 })).rejects.toBeInstanceOf(RangeError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends no Authorization header when no token is available', async () => {
    const { service, fetchImpl } = setup(null);
    await service.listOrders({ status: 'PENDING', sort: 'createdAt', page: 1, size: 100 });
    expect(requestOf(fetchImpl).headers.has('Authorization')).toBe(false);
  });

  it('changes status with PATCH, a JSON body and the Idempotency-Key header', async () => {
    const order = { id: 'o-1', status: 'PREPARING' };
    const { service, fetchImpl } = setup('t', async () => jsonResponse(order));
    const result = await service.updateOrderStatus('o-1', { status: 'PREPARING' }, 'key-1');

    const { url, init, headers } = requestOf(fetchImpl);
    expect(url).toBe('/v1/orders/o-1/status');
    expect(init.method).toBe('PATCH');
    expect(init.body).toBe('{"status":"PREPARING"}');
    expect(headers.get('Idempotency-Key')).toBe('key-1');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(result).toEqual(order);
  });

  it('parses application/problem+json errors', async () => {
    const problem = { type: 'about:blank', title: 'Invalid status transition', status: 409, code: 'INVALID_STATUS_TRANSITION' };
    const { service } = setup('t', async () => jsonResponse(problem, 409, 'application/problem+json'));

    const error = await service.updateOrderStatus('o-1', { status: 'PREPARING' }, 'k').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect((error as ApiProblemError).status).toBe(409);
    expect((error as ApiProblemError).code).toBe('INVALID_STATUS_TRANSITION');
    expect((error as ApiProblemError).problem).toEqual(problem);
  });

  it('keeps the status of error responses that are not Problem Details', async () => {
    const { service } = setup('t', async () => new Response('<html>Bad gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }));
    const error = await service.listOrders({ status: 'PENDING', sort: 'createdAt', page: 1, size: 100 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect((error as ApiProblemError).status).toBe(502);
    expect((error as ApiProblemError).problem).toBeUndefined();
  });

  it('rejects a successful response that is not JSON', async () => {
    const { service } = setup('t', async () => new Response('ok', { status: 200, headers: { 'Content-Type': 'text/plain' } }));
    await expect(service.listOrders({ status: 'PENDING', sort: 'createdAt', page: 1, size: 100 })).rejects.toBeInstanceOf(
      UnexpectedResponseError,
    );
  });

  it.each([
    ['2xx with broken JSON', true, () => new Response('{"id":"o-1",', { status: 200, headers: { 'Content-Type': 'application/json' } })],
    ['2xx with an unexpected Content-Type', true, () => new Response('<html>ok</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })],
    ['502 without Problem Details', true, () => new Response('<html>Bad gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } })],
    ['404 without Problem Details', false, () => new Response('<html>Not found</html>', { status: 404, headers: { 'Content-Type': 'text/html' } })],
    ['409 Problem Details', false, () => jsonResponse({ type: 'about:blank', title: 'Conflict', status: 409, code: 'INVALID_STATUS_TRANSITION' }, 409, 'application/problem+json')],
  ])('status change answered with %s: uncertain = %s', async (_name, uncertain, response) => {
    const { service } = setup('t', async () => response());
    const error = await service.updateOrderStatus('o-1', { status: 'PREPARING' }, 'k').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(isUncertainOutcome(error)).toBe(uncertain);
  });

  it('separates network failures from cancelled requests', async () => {
    const failing = setup('t', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      failing.service.listOrders({ status: 'PENDING', sort: 'createdAt', page: 1, size: 100 }),
    ).rejects.toBeInstanceOf(NetworkError);

    const controller = new AbortController();
    const aborted = setup('t', async () => {
      controller.abort();
      throw new DOMException('The operation was aborted.', 'AbortError');
    });
    await expect(
      aborted.service.listOrders({ status: 'PENDING', sort: 'createdAt', page: 1, size: 100 }, { signal: controller.signal }),
    ).rejects.toBeInstanceOf(RequestAbortedError);
  });
});

describe('createHttpOrdersService createOrder (POST /orders)', () => {
  const body = {
    tableLabel: 'T12',
    items: [
      { menuItemId: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c01', quantity: 2, note: 'Extra crispy' },
      { menuItemId: '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c02', quantity: 1 },
    ],
  };
  const waiter = { id: 'u-1', username: 'waiter01', fullName: 'Demo Waiter' };
  const created = {
    id: 'o-9',
    orderNumber: 1043,
    status: 'PENDING',
    tableLabel: 'T12',
    items: [{ id: 'oi-1', menuItemId: body.items[0]!.menuItemId, menuItemName: 'Menemen', quantity: 2, unitPrice: 120, recipeVersion: 1 }],
    totalPrice: 240,
    createdBy: waiter,
    createdAt: '2026-12-03T12:00:00Z',
    updatedAt: '2026-12-03T12:00:00Z',
    statusHistory: [{ toStatus: 'PENDING', changedBy: waiter, changedAt: '2026-12-03T12:00:00Z' }],
  };

  it('posts the body as JSON with the Idempotency-Key and the bearer token', async () => {
    const { service, fetchImpl } = setup('token-123', async () => jsonResponse(created, 201));
    const result = await service.createOrder(body, 'key-1');

    const { url, init, headers } = requestOf(fetchImpl);
    expect(url).toBe('/v1/orders');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify(body));
    expect(JSON.parse(init.body as string)).toEqual(body);
    expect(headers.get('Idempotency-Key')).toBe('key-1');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Authorization')).toBe('Bearer token-123');
    expect(result).toEqual(created);
  });

  it('sends the same body and key again when the caller retries', async () => {
    const { service, fetchImpl } = setup('t', async () => jsonResponse(created, 201));
    await service.createOrder(body, 'key-1');
    await service.createOrder(body, 'key-1');

    const [first, second] = fetchImpl.mock.calls.map(([, init]) => ({ body: init!.body, key: new Headers(init!.headers).get('Idempotency-Key') }));
    expect(second).toEqual(first);
  });

  it('passes 409 INSUFFICIENT_STOCK on with its shortages', async () => {
    const problem = {
      type: '/problems/insufficient-stock',
      title: 'Insufficient stock',
      status: 409,
      code: 'INSUFFICIENT_STOCK',
      shortages: [{ ingredientId: 'i-1', ingredientName: 'Mozzarella', unit: 'g', required: 500, available: 320 }],
    };
    const { service } = setup('t', async () => jsonResponse(problem, 409, 'application/problem+json'));

    const error = await service.createOrder(body, 'key-1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect((error as ApiProblemError).code).toBe('INSUFFICIENT_STOCK');
    expect((error as ApiProblemError).problem?.shortages).toEqual(problem.shortages);
    expect(isUncertainOutcome(error)).toBe(false);
  });

  it.each([
    ['no answer', NetworkError, true, async (): Promise<Response> => { throw new TypeError('Failed to fetch'); }],
    ['503 SERVICE_UNAVAILABLE', ApiProblemError, true, async () => jsonResponse({ type: 'about:blank', title: 'Service unavailable', status: 503, code: 'SERVICE_UNAVAILABLE' }, 503, 'application/problem+json')],
    ['201 with a body that is not JSON', UnexpectedResponseError, true, async () => new Response('{"id":', { status: 201, headers: { 'Content-Type': 'application/json' } })],
    ['422 MENU_ITEM_UNAVAILABLE', ApiProblemError, false, async () => jsonResponse({ type: 'about:blank', title: 'Menu item unavailable', status: 422, code: 'MENU_ITEM_UNAVAILABLE' }, 422, 'application/problem+json')],
  ])('throws on %s, with uncertain set as in the table', async (_name, type, uncertain, response) => {
    const { service } = setup('t', response);
    const error = await service.createOrder(body, 'key-1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(type);
    expect(isUncertainOutcome(error)).toBe(uncertain);
  });

  it.each([
    ['an empty object', {}],
    ['null', null],
    ['an order without statusHistory', { ...created, statusHistory: undefined }],
    ['an order without items', { ...created, items: [] }],
  ])('treats a 201 with JSON that is not an Order (%s) as an uncertain outcome, not a success', async (_case, json) => {
    const { service } = setup('t', async () => jsonResponse(json, 201));
    const error = await service.createOrder(body, 'key-1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect((error as UnexpectedResponseError).status).toBe(201);
    expect(isUncertainOutcome(error)).toBe(true);
  });

  it('accepts a valid replayed order that is no longer PENDING', async () => {
    const replayed = { ...created, status: 'PREPARING', preparationStartedAt: '2026-12-03T12:05:00Z' };
    const { service } = setup('t', async () => {
      const response = jsonResponse(replayed, 201);
      response.headers.set('Idempotent-Replayed', 'true');
      return response;
    });
    await expect(service.createOrder(body, 'key-1')).resolves.toEqual(replayed);
  });

  it('checks only POST /orders: listing and status changes still return their bodies as before', async () => {
    const { service } = setup('t', async () => jsonResponse({ id: 'o-1' }));
    await expect(service.updateOrderStatus('o-1', { status: 'PREPARING' }, 'key-2')).resolves.toEqual({ id: 'o-1' });
    await expect(service.listOrders({ status: 'PENDING', sort: 'createdAt', page: 1, size: 100 })).resolves.toEqual({ id: 'o-1' });
  });
});
