import { describe, expect, it, vi } from 'vitest';
import { createMenuService } from './createMenuService';
import { ApiProblemError, NetworkError, UnexpectedResponseError } from './errors';
import { createHttpMenuService } from './httpMenuService';
import { loadWaiterMenu, MenuChangedError, type ListMenuItemsQuery, type MenuItemPage, type MenuService } from './menuService';
import { createMockMenuService } from './mock/mockMenuService';
import { sampleMenuItems } from './mock/sampleScreens';
import type { MenuItem } from './types';

// loadWaiterMenu with the mock, with scripted pages and through the HTTP adapter over a fetch
// that answers from the mock. None of this calls a real backend.

function item(n: number, overrides: Partial<MenuItem> = {}): MenuItem {
  return {
    id: `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`,
    name: `Dish ${n}`,
    price: 100 + n,
    active: true,
    availablePortions: n % 7,
    createdAt: '2026-11-01T09:00:00Z',
    updatedAt: '2026-11-01T09:00:00Z',
    ...overrides,
  };
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => item(from + i));

/** A service that returns the given pages in order and records the queries. */
function scripted(pages: Array<MenuItemPage | Error>) {
  const queries: ListMenuItemsQuery[] = [];
  const service: MenuService = {
    async listMenuItems(query) {
      queries.push(query);
      const next = pages.shift();
      if (next === undefined) throw new Error('unexpected request');
      if (next instanceof Error) throw next;
      return next;
    },
  };
  return { service, queries };
}

const pageOf = (items: MenuItem[], number: number, totalItems: number, totalPages: number): MenuItemPage => ({
  items,
  page: { number, size: 100, totalItems, totalPages },
});

describe('loadWaiterMenu', () => {
  it('reads every page of active items, 100 at a time, in server order', async () => {
    const all = [...range(1, 150), item(151, { active: false, availablePortions: 0 }), ...range(152, 230)];
    const mock = createMockMenuService({ items: all });

    const menu = await loadWaiterMenu(mock);

    expect(mock.calls).toEqual([
      { page: 1, size: 100, active: true },
      { page: 2, size: 100, active: true },
      { page: 3, size: 100, active: true },
    ]);
    expect(menu).toHaveLength(229);
    expect(menu.map((m) => m.name)).toEqual(all.filter((m) => m.active).map((m) => m.name));
  });

  it('keeps active items with no portions and drops inactive ones the server returned anyway', async () => {
    const { service } = scripted([
      pageOf([item(1, { availablePortions: 0 }), item(2, { active: false }), item(3)], 1, 3, 1),
    ]);
    const menu = await loadWaiterMenu(service);
    expect(menu.map((m) => [m.name, m.availablePortions])).toEqual([
      ['Dish 1', 0],
      ['Dish 3', 3],
    ]);
  });

  it('starts again when the total changes between pages, and returns the consistent second pass', async () => {
    const { service, queries } = scripted([
      pageOf(range(1, 100), 1, 150, 2),
      pageOf(range(102, 151), 2, 151, 2), // a dish was added while loading
      pageOf(range(1, 100), 1, 151, 2),
      pageOf(range(101, 151), 2, 151, 2),
    ]);
    const menu = await loadWaiterMenu(service);
    expect(queries.map((q) => q.page)).toEqual([1, 2, 1, 2]);
    expect(menu).toHaveLength(151);
  });

  it.each([
    ['the total changes again', () => [
      pageOf(range(1, 100), 1, 150, 2),
      pageOf(range(102, 151), 2, 151, 2),
      pageOf(range(1, 100), 1, 151, 2),
      pageOf(range(101, 150), 2, 150, 2),
    ]],
    ['an empty page comes before the last page', () => [
      pageOf(range(1, 100), 1, 300, 3),
      pageOf([], 2, 300, 3),
      pageOf(range(1, 100), 1, 300, 3),
      pageOf([], 2, 300, 3),
    ]],
    ['a page before the last is short', () => [
      pageOf(range(1, 100), 1, 250, 3),
      pageOf(range(101, 199), 2, 250, 3),
      pageOf(range(1, 100), 1, 250, 3),
      pageOf(range(101, 199), 2, 250, 3),
    ]],
    ['an item shows up on two pages', () => [
      pageOf(range(1, 100), 1, 150, 2),
      pageOf(range(100, 149), 2, 150, 2),
      pageOf(range(1, 100), 1, 150, 2),
      pageOf(range(100, 149), 2, 150, 2),
    ]],
    ['the server repeats page 1 under the requested number', () => [
      pageOf(range(1, 100), 1, 150, 2),
      { ...pageOf(range(1, 50), 2, 150, 2) },
      pageOf(range(1, 100), 1, 150, 2),
      { ...pageOf(range(1, 50), 2, 150, 2) },
    ]],
  ])('fails with a retry message, and returns no partial menu, when %s in both passes', async (_name, pages) => {
    const { service, queries } = scripted(pages());
    const error = await loadWaiterMenu(service).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MenuChangedError);
    expect((error as Error).message).toBe('The menu changed while it was loading. Try again.');
    expect(queries.map((q) => q.page)).toEqual([1, 2, 1, 2]);
  });

  it('returns an empty menu after one request when there are no items', async () => {
    const { service, queries } = scripted([pageOf([], 1, 0, 0)]);
    await expect(loadWaiterMenu(service)).resolves.toEqual([]);
    expect(queries).toHaveLength(1);
  });

  it.each([
    ['another page number than requested', { ...pageOf(range(1, 100), 1, 150, 2), page: { number: 2, size: 100, totalItems: 150, totalPages: 2 } }],
    ['another page size', { items: range(1, 20), page: { number: 1, size: 20, totalItems: 150, totalPages: 8 } }],
    ['totalPages that does not fit totalItems', pageOf(range(1, 100), 1, 150, 1)],
    ['no totalItems', { items: [item(1)], page: { number: 1, size: 100, totalPages: 1 } }],
    ['more items than the page size', pageOf(range(1, 101), 1, 101, 2)],
    ['no page information', { items: [item(1)] }],
  ])('rejects a page with %s', async (_name, page) => {
    const { service, queries } = scripted([page as MenuItemPage]);
    await expect(loadWaiterMenu(service)).rejects.toBeInstanceOf(UnexpectedResponseError);
    expect(queries).toHaveLength(1);
  });

  it('throws the error of a failed page and returns no partial menu', async () => {
    const failure = new ApiProblemError(503, { type: 'about:blank', title: 'Service unavailable', status: 503, code: 'SERVICE_UNAVAILABLE' });
    const { service } = scripted([pageOf(range(1, 100), 1, 150, 2), failure]);
    await expect(loadWaiterMenu(service)).rejects.toBe(failure);
  });

  it('passes the abort signal to every page request', async () => {
    const listMenuItems = vi.fn<MenuService['listMenuItems']>(async () => pageOf([item(1)], 1, 1, 1));
    const controller = new AbortController();
    await loadWaiterMenu({ listMenuItems }, { signal: controller.signal });
    expect(listMenuItems).toHaveBeenCalledWith({ page: 1, size: 100, active: true }, { signal: controller.signal });
  });

  it('gives the same menu through the HTTP adapter as from the mock it reads', async () => {
    const all = [...range(1, 120), item(121, { active: false }), ...range(122, 205)];
    const mock = createMockMenuService({ items: all });
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input), 'http://localhost');
      expect(url.pathname).toBe('/v1/menu-items');
      const params = url.searchParams;
      const page = await mock.listMenuItems({
        page: Number(params.get('page')),
        size: Number(params.get('size')),
        active: params.get('active') === 'true',
      });
      return new Response(JSON.stringify(page), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    const http = createHttpMenuService({ baseUrl: '/v1', getAccessToken: () => 't', fetchImpl });

    const viaHttp = await loadWaiterMenu(http);
    const direct = await loadWaiterMenu(createMockMenuService({ items: all }));
    expect(viaHttp).toEqual(direct);
    expect(viaHttp).toHaveLength(204);
  });
});

describe('createMenuService', () => {
  it('uses the API in http mode and never the sample menu', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch');
    });
    const service = createMenuService({ mode: 'http', apiBaseUrl: '/v1' }, { getAccessToken: () => 'token-1', fetchImpl });

    await expect(loadWaiterMenu(service)).rejects.toBeInstanceOf(NetworkError);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe('/v1/menu-items?page=1&size=100&active=true');
    expect(new Headers(init!.headers).get('Authorization')).toBe('Bearer token-1');
  });

  it('uses the sample menu of scr-02a in mock mode', async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const service = createMenuService({ mode: 'mock', apiBaseUrl: '/v1' }, { getAccessToken: () => null, fetchImpl });
    vi.useFakeTimers();
    const loading = loadWaiterMenu(service);
    await vi.runAllTimersAsync();
    const menu = await loading;
    vi.useRealTimers();
    expect(menu).toEqual(sampleMenuItems().filter((m) => m.active));
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
