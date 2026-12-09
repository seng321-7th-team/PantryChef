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
