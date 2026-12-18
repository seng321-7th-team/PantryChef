import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, NetworkError, RequestAbortedError, UnexpectedResponseError } from './errors';
import { createHttpInventoryService } from './httpInventoryService';
import type { InventoryItemPage, StockMovementPage } from './types';

// The HTTP adapter with scripted fetch answers; no API is called.

const inventoryPage: InventoryItemPage = {
  items: [
    {
      ingredientId: '00000000-0000-4000-8000-000000000001',
      ingredientName: 'Flour',
      ingredientActive: true,
      unit: 'g',
      onHand: 1000,
      reserved: 200,
      available: 800,
      lowStockThreshold: 500,
      lowStock: false,
      updatedAt: '2026-12-07T09:00:00Z',
    },
  ],
  page: { number: 1, size: 50, totalItems: 1, totalPages: 1 },
};

const movementPage: StockMovementPage = { items: [], page: { number: 2, size: 20, totalItems: 21, totalPages: 2 } };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problem(status: number, code: string) {
  return new Response(JSON.stringify({ type: 'about:blank', title: code, status, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

function setup(answer: () => Response | Promise<Response>) {
  const fetchImpl = vi.fn<typeof fetch>(async () => answer());
  const onUnauthorized = vi.fn();
  const service = createHttpInventoryService({ baseUrl: '/v1', getAccessToken: () => 'jwt', onUnauthorized, fetchImpl });
  const sent = () => {
    const [input, init] = fetchImpl.mock.calls[0]!;
    return { url: String(input), method: init?.method, authorization: new Headers(init?.headers).get('Authorization') };
  };
  return { service, fetchImpl, onUnauthorized, sent };
}

describe('createHttpInventoryService', () => {
  it('reads GET /inventory with page and size only when no filter is set', async () => {
    const { service, sent } = setup(() => json(inventoryPage));
    await expect(service.listInventory({ page: 1, size: 50 })).resolves.toEqual(inventoryPage);
    expect(sent()).toEqual({ url: '/v1/inventory?page=1&size=50', method: 'GET', authorization: 'Bearer jwt' });
  });

  it('sends the active and lowStock filters', async () => {
    const { service, sent } = setup(() => json(inventoryPage));
    await service.listInventory({ page: 2, size: 10, active: false, lowStock: true });
    expect(sent().url).toBe('/v1/inventory?page=2&size=10&active=false&lowStock=true');
  });

  it('reads GET /inventory/movements with its filters', async () => {
    const { service, sent } = setup(() => json(movementPage));
    await expect(
      service.listMovements({
        page: 2,
        size: 20,
        ingredientId: '00000000-0000-4000-8000-000000000001',
        type: 'ADJUSTMENT',
        from: '2026-12-07T00:00:00+03:00',
      }),
    ).resolves.toEqual(movementPage);
    expect(sent().url).toBe(
      '/v1/inventory/movements?page=2&size=20&ingredientId=00000000-0000-4000-8000-000000000001&type=ADJUSTMENT&from=2026-12-07T00%3A00%3A00%2B03%3A00',
    );
  });

  it('passes a 401 to the session handler and rejects with the Problem', async () => {
    const { service, onUnauthorized } = setup(() => problem(401, 'UNAUTHENTICATED'));
    const error = await service.listInventory({ page: 1, size: 50 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect(error).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('rejects a 403 without ending the session', async () => {
    const { service, onUnauthorized } = setup(() => problem(403, 'FORBIDDEN'));
    await expect(service.listMovements({ page: 1, size: 20 })).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it.each([
    ['an object without items', { page: inventoryPage.page }],
    ['items without page metadata', { items: [] }],
    ['a page number that is not an integer', { items: [], page: { ...inventoryPage.page, number: '1' } }],
  ])('rejects %s as an unreadable answer', async (_label, body) => {
    const { service } = setup(() => json(body));
    await expect(service.listInventory({ page: 1, size: 50 })).rejects.toBeInstanceOf(UnexpectedResponseError);
  });

  it('reports a missing answer and an abort as such', async () => {
    const failing = setup(() => Promise.reject(new TypeError('offline')));
    await expect(failing.service.listInventory({ page: 1, size: 50 })).rejects.toBeInstanceOf(NetworkError);

    const controller = new AbortController();
    controller.abort();
    const aborted = setup(() => Promise.reject(new DOMException('aborted', 'AbortError')));
    await expect(aborted.service.listInventory({ page: 1, size: 50 }, { signal: controller.signal })).rejects.toBeInstanceOf(
      RequestAbortedError,
    );
  });
});

describe('createHttpInventoryService listMovements (GET /inventory/movements)', () => {
  const movement = {
    id: '00000000-0000-4000-8000-000000000901',
    ingredientId: '00000000-0000-4000-8000-000000000001',
    ingredientName: 'Flour',
    unit: 'g',
    type: 'RESERVE',
    quantity: 300,
    onHandAfter: 1000,
    reservedAfter: 300,
    orderId: '00000000-0000-4000-8000-000000000a01',
    performedBy: { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' },
    createdAt: '2026-12-09T09:00:00Z',
  };
  const page = { items: [movement], page: { number: 1, size: 20, totalItems: 1, totalPages: 1 } };

  it('returns the movements with the ingredient name and the unit of each', async () => {
    const { service, sent } = setup(() => json(page));
    await expect(service.listMovements({ page: 1, size: 20 })).resolves.toEqual(page);
    expect(sent().url).toBe('/v1/inventory/movements?page=1&size=20');
  });

  it.each(['g', 'ml', 'piece'])('accepts the unit %s', async (unit) => {
    const { service } = setup(() => json({ ...page, items: [{ ...movement, unit }] }));
    await expect(service.listMovements({ page: 1, size: 20 })).resolves.toMatchObject({ items: [{ unit }] });
  });

  it.each([
    ['without ingredientName', { ...movement, ingredientName: undefined }],
    ['with an ingredientName that is not a string', { ...movement, ingredientName: 7 }],
    ['without unit', { ...movement, unit: undefined }],
    ['with a unit outside the contract', { ...movement, unit: 'kg' }],
    ['that is not an object', 'RESERVE'],
  ])('rejects a movement %s as an unreadable answer', async (_label, item) => {
    const { service } = setup(() => json({ ...page, items: [movement, item] }));
    const error = await service.listMovements({ page: 1, size: 20 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect(error).toMatchObject({ status: 200 });
  });

  it('still accepts an empty page', async () => {
    const { service } = setup(() => json(movementPage));
    await expect(service.listMovements({ page: 2, size: 20 })).resolves.toEqual(movementPage);
  });
});

describe('createHttpInventoryService adjustStock (POST /inventory/adjustments)', () => {
  const ingredientId = '00000000-0000-4000-8000-000000000001';
  const movement = {
    id: '00000000-0000-4000-8000-000000000901',
    ingredientId,
    type: 'ADJUSTMENT',
    quantity: 5000,
    onHandAfter: 6000,
    reservedAfter: 200,
    reason: 'PURCHASE_RECEIVED',
    performedBy: { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' },
    createdAt: '2026-12-09T09:00:00Z',
  };

  function posted(fetchImpl: ReturnType<typeof setup>['fetchImpl']) {
    const [input, init] = fetchImpl.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    return {
      url: String(input),
      method: init?.method,
      contentType: headers.get('Content-Type'),
      authorization: headers.get('Authorization'),
      idempotencyKey: headers.get('Idempotency-Key'),
      body: JSON.parse(String(init?.body)) as unknown,
    };
  }

  it('posts exactly the fields of StockAdjustmentInput and returns the movement', async () => {
    const { service, fetchImpl } = setup(() => json(movement, 201));
    const extra = { ingredientId, quantityDelta: 5000, reason: 'PURCHASE_RECEIVED', note: 'Weekly order', stray: 1 } as never;
    await expect(service.adjustStock!(extra)).resolves.toEqual(movement);
    expect(posted(fetchImpl)).toEqual({
      url: '/v1/inventory/adjustments',
      method: 'POST',
      contentType: 'application/json',
      authorization: 'Bearer jwt',
      // The contract has no Idempotency-Key for this request.
      idempotencyKey: null,
      body: { ingredientId, quantityDelta: 5000, reason: 'PURCHASE_RECEIVED', note: 'Weekly order' },
    });
  });

  it('accepts a recorded adjustment without ingredientName and unit: the form only needs to know it was saved', async () => {
    const { service } = setup(() => json(movement, 201));
    await expect(service.adjustStock!({ ingredientId, quantityDelta: 5000, reason: 'PURCHASE_RECEIVED' })).resolves.toEqual(movement);
  });

  it('leaves note out when it is not set', async () => {
    const { service, fetchImpl } = setup(() => json(movement, 201));
    await service.adjustStock!({ ingredientId, quantityDelta: -250, reason: 'WASTE' });
    expect(posted(fetchImpl).body).toEqual({ ingredientId, quantityDelta: -250, reason: 'WASTE' });
  });

  it.each([
    ['an empty body', null],
    ['a movement of another type', { ...movement, type: 'RESERVE' }],
    ['a movement without onHandAfter', { ...movement, onHandAfter: undefined }],
  ])('rejects a 201 with %s as an unreadable answer with status 201', async (_label, body) => {
    const { service } = setup(() => json(body, 201));
    const error = await service.adjustStock!({ ingredientId, quantityDelta: 1, reason: 'OTHER' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect(error).toMatchObject({ status: 201 });
  });

  it.each([
    [409, 'NEGATIVE_AVAILABLE_STOCK'],
    [409, 'DUPLICATE_RESOURCE'],
    [404, 'RESOURCE_NOT_FOUND'],
    [422, 'VALIDATION_FAILED'],
    [403, 'FORBIDDEN'],
    [503, 'SERVICE_UNAVAILABLE'],
  ])('rejects %i %s with the Problem and keeps the session', async (status, code) => {
    const { service, onUnauthorized } = setup(() => problem(status, code));
    await expect(service.adjustStock!({ ingredientId, quantityDelta: -1, reason: 'WASTE' })).rejects.toMatchObject({ status, code });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('passes a 401 to the session handler', async () => {
    const { service, onUnauthorized } = setup(() => problem(401, 'UNAUTHENTICATED'));
    await expect(service.adjustStock!({ ingredientId, quantityDelta: 1, reason: 'OTHER' })).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('reports a missing answer as a NetworkError', async () => {
    const { service } = setup(() => Promise.reject(new TypeError('offline')));
    await expect(service.adjustStock!({ ingredientId, quantityDelta: 1, reason: 'OTHER' })).rejects.toBeInstanceOf(NetworkError);
  });
});

describe('createHttpInventoryService listLowStockAlerts (GET /inventory/low-stock-alerts)', () => {
  const list = { items: [{ ingredientId: 'i-1', ingredientName: 'Rice' }], generatedAt: '2026-12-17T10:00:00Z' };

  it('reads the list without any query, with the session token', async () => {
    const { service, sent } = setup(() => json(list));
    await expect(service.listLowStockAlerts()).resolves.toEqual(list);
    expect(sent()).toEqual({ url: '/v1/inventory/low-stock-alerts', method: 'GET', authorization: 'Bearer jwt' });
  });

  it.each([[{}], [{ items: null }], [{ items: [{ ingredientId: 'i-1' }] }]])('rejects an answer that is not the list: %j', async (body) => {
    const { service } = setup(() => json(body));
    await expect(service.listLowStockAlerts()).rejects.toBeInstanceOf(UnexpectedResponseError);
  });
});
