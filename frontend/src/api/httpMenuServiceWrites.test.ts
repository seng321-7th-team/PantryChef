import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, isUncertainOutcome, NetworkError, UnexpectedResponseError } from './errors';
import { createHttpMenuService } from './httpMenuService';
import { createMockMenuService } from './mock/mockMenuService';
import { loadAllMenuItems, MENU_PAGE_SIZE, type MenuItemPage, type MenuService } from './menuService';
import type { MenuItem } from './types';

// Adapter tests for the menu item writes, with controlled fetch answers. They are not tests against
// a real backend.

const ITEM: MenuItem = {
  id: '00000000-0000-4000-8000-000000000301',
  name: 'Rice Bowl',
  description: 'Rice prepared to order.',
  price: 90,
  active: true,
  availablePortions: 12,
  createdAt: '2026-12-10T09:00:00Z',
  updatedAt: '2026-12-10T09:00:00Z',
};
const RICE = '00000000-0000-4000-8000-000000000101';

function jsonResponse(body: unknown, status = 200, type = 'application/json') {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type } });
}

function setup(response: () => Promise<Response>) {
  const fetchImpl = vi.fn<typeof fetch>(() => response());
  const onUnauthorized = vi.fn();
  const service = createHttpMenuService({ baseUrl: '/v1', getAccessToken: () => 'token-123', fetchImpl, onUnauthorized });
  return { service, fetchImpl, onUnauthorized };
}

function requestOf(fetchImpl: ReturnType<typeof setup>['fetchImpl']) {
  const [url, init] = fetchImpl.mock.calls[0]!;
  return { url: String(url), init: init!, headers: new Headers(init!.headers) };
}

describe('createHttpMenuService writes', () => {
  it('sends POST /menu-items with the fields of MenuItemCreate, no Idempotency-Key, and returns the 201 item', async () => {
    const { service, fetchImpl } = setup(async () => jsonResponse(ITEM, 201));
    const input = { name: ' Rice Bowl ', price: 90, active: true, recipe: { lines: [{ ingredientId: RICE, quantity: 100 }] } };
    const created = await service.createMenuItem!({ ...input, extra: 'x' } as typeof input);

    const { url, init, headers } = requestOf(fetchImpl);
    expect(url).toBe('/v1/menu-items');
    expect(init.method).toBe('POST');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Authorization')).toBe('Bearer token-123');
    expect(headers.has('Idempotency-Key')).toBe(false);
    expect(JSON.parse(String(init.body))).toEqual(input);
    expect(created).toEqual(ITEM);
  });

  it('sends the description of a new item only when it is given', async () => {
    const { service, fetchImpl } = setup(async () => jsonResponse(ITEM, 201));
    await service.createMenuItem!({ name: 'Rice Bowl', description: 'Warm', price: 90, recipe: { lines: [{ ingredientId: RICE, quantity: 1 }] } });
    expect(JSON.parse(String(requestOf(fetchImpl).init.body))).toEqual({
      name: 'Rice Bowl',
      description: 'Warm',
      price: 90,
      recipe: { lines: [{ ingredientId: RICE, quantity: 1 }] },
    });
  });

  it('treats a 201 without a menu item as an unclear answer', async () => {
    const { service } = setup(async () => jsonResponse({ ok: true }, 201));
    const error = await service.createMenuItem!({ name: 'A', price: 1, recipe: { lines: [] } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect(isUncertainOutcome(error)).toBe(true);
  });

  it('sends PUT /menu-items/{id} with name, description, price and active', async () => {
    const archived = { ...ITEM, active: false, availablePortions: 0 };
    const { service, fetchImpl } = setup(async () => jsonResponse(archived));
    const body = { name: 'Rice Bowl', description: '', price: 95.5, active: false };
    const updated = await service.updateMenuItem!('id/with space', { ...body, extra: 1 } as typeof body);

    const { url, init } = requestOf(fetchImpl);
    expect(url).toBe('/v1/menu-items/id%2Fwith%20space');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(String(init.body))).toEqual(body);
    expect(updated).toEqual(archived);
  });

  it('leaves the description out of PUT when it is not given', async () => {
    const { service, fetchImpl } = setup(async () => jsonResponse(ITEM));
    await service.updateMenuItem!(ITEM.id, { name: 'Rice Bowl', price: 90, active: true });
    expect(JSON.parse(String(requestOf(fetchImpl).init.body))).toEqual({ name: 'Rice Bowl', price: 90, active: true });
  });

  it('treats a PUT 200 without a menu item as an unclear answer', async () => {
    const { service } = setup(async () => jsonResponse({ id: ITEM.id }));
    const error = await service.updateMenuItem!(ITEM.id, { name: 'A', price: 1, active: true }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect(isUncertainOutcome(error)).toBe(true);
  });

  it('sends DELETE /menu-items/{id} without a body and accepts the 204 answer', async () => {
    const { service, fetchImpl } = setup(async () => new Response(null, { status: 204 }));
    await expect(service.archiveMenuItem!(ITEM.id)).resolves.toBeUndefined();
    const { url, init } = requestOf(fetchImpl);
    expect(url).toBe(`/v1/menu-items/${ITEM.id}`);
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
  });

  it('treats a DELETE 200 with a body as an unclear answer, not as success', async () => {
    const { service } = setup(async () => jsonResponse(ITEM));
    const error = await service.archiveMenuItem!(ITEM.id).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnexpectedResponseError);
    expect(isUncertainOutcome(error)).toBe(true);
  });

  it('passes 409 RESOURCE_IN_USE on as Problem Details', async () => {
    const problem = { type: 'about:blank', title: 'Resource in use', status: 409, code: 'RESOURCE_IN_USE', detail: 'In an open order.' };
    const { service } = setup(async () => jsonResponse(problem, 409, 'application/problem+json'));
    const error = await service.archiveMenuItem!(ITEM.id).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect((error as ApiProblemError).code).toBe('RESOURCE_IN_USE');
  });

  it('passes a 401 to the session handler', async () => {
    const problem = { type: 'about:blank', title: 'Unauthenticated', status: 401, code: 'UNAUTHENTICATED' };
    const { service, onUnauthorized } = setup(async () => jsonResponse(problem, 401, 'application/problem+json'));
    await expect(service.updateMenuItem!(ITEM.id, { name: 'A', price: 1, active: true })).rejects.toBeInstanceOf(ApiProblemError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('reports no answer as a NetworkError', async () => {
    const { service } = setup(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(service.archiveMenuItem!(ITEM.id)).rejects.toBeInstanceOf(NetworkError);
  });

  it('is not offered by the mock service, so mock mode keeps the writes disabled', () => {
    const mock = createMockMenuService({ items: [] });
    expect(mock.createMenuItem).toBeUndefined();
    expect(mock.updateMenuItem).toBeUndefined();
    expect(mock.archiveMenuItem).toBeUndefined();
  });
});

describe('loadAllMenuItems', () => {
  function pages(...all: MenuItem[][]): MenuService & { queries: unknown[] } {
    const queries: unknown[] = [];
    return {
      queries,
      listMenuItems: async (query) => {
        queries.push(query);
        const number = query.page ?? 1;
        const items = all[number - 1] ?? [];
        const totalItems = all.reduce((sum, page) => sum + page.length, 0);
        const result: MenuItemPage = { items, page: { number, size: MENU_PAGE_SIZE, totalItems, totalPages: all.length } };
        return result;
      },
    };
  }

  it('reads every page without the active filter, so archived items are included', async () => {
    const archived = { ...ITEM, id: 'b', active: false };
    const service = pages([ITEM], [archived]);
    expect(await loadAllMenuItems(service)).toEqual([ITEM, archived]);
    expect(service.queries).toEqual([
      { page: 1, size: MENU_PAGE_SIZE },
      { page: 2, size: MENU_PAGE_SIZE },
    ]);
  });

  it('stops after the first page of an empty list', async () => {
    const service = pages();
    expect(await loadAllMenuItems(service)).toEqual([]);
    expect(service.queries).toHaveLength(1);
  });

  it('rejects a page without items as an unclear answer', async () => {
    const service: MenuService = { listMenuItems: async () => ({}) as MenuItemPage };
    await expect(loadAllMenuItems(service)).rejects.toBeInstanceOf(UnexpectedResponseError);
  });
});
