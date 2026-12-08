import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError, RequestAbortedError, UnexpectedResponseError } from '../errors';
import type { MenuItem } from '../types';
import { createMockMenuService } from './mockMenuService';
import { sampleMenuItems } from './sampleScreens';

const menu = sampleMenuItems();
const archived: MenuItem = { ...menu[0]!, id: '00000000-0000-4000-8000-000000000399', name: 'Şakşuka', active: false, availablePortions: 0 };

describe('createMockMenuService', () => {
  it('uses the contract defaults: page 1, 20 items, active and archived items', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ ...menu[0]!, id: `id-${i}`, name: `Dish ${i}` }));
    const mock = createMockMenuService({ items: [...many, archived] });
    const page = await mock.listMenuItems({});
    expect(page.items).toHaveLength(20);
    expect(page.page).toEqual({ number: 1, size: 20, totalItems: 26, totalPages: 2 });
  });

  it('filters by active and searches names without case', async () => {
    const mock = createMockMenuService({ items: [...menu, archived] });
    expect((await mock.listMenuItems({ active: true })).items.map((m) => m.name)).toEqual(menu.map((m) => m.name));
    expect((await mock.listMenuItems({ active: false })).items.map((m) => m.name)).toEqual(['Şakşuka']);
    expect((await mock.listMenuItems({ search: 'şAK' })).items.map((m) => m.name)).toEqual(['Şakşuka']);
    expect((await mock.listMenuItems({ search: 'soup', active: true })).items.map((m) => m.name)).toEqual(['Lentil Soup']);
  });

  it('returns later pages and an empty page past the end', async () => {
    const mock = createMockMenuService({ items: menu });
    expect((await mock.listMenuItems({ page: 2, size: 4 })).items.map((m) => m.name)).toEqual(['Köfte Plate', 'Rice Pudding']);
    expect(await mock.listMenuItems({ page: 3, size: 4 })).toEqual({
      items: [],
      page: { number: 3, size: 4, totalItems: 6, totalPages: 2 },
    });
  });

  it.each([
    [{ page: 0 }, 'page'],
    [{ size: 0 }, 'size'],
    [{ size: 101 }, 'size'],
    [{ size: 2.5 }, 'size'],
    [{ search: 'x'.repeat(101) }, 'search'],
  ])('answers 400 VALIDATION_FAILED for %o', async (query, field) => {
    const error = await createMockMenuService({ items: menu }).listMenuItems(query).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblemError);
    expect((error as ApiProblemError).status).toBe(400);
    expect((error as ApiProblemError).problem?.errors?.[0]?.field).toBe(field);
  });

  it('fails once in the requested way, then answers normally', async () => {
    const mock = createMockMenuService({ items: menu });
    mock.failNext('network');
    mock.failNext('service-unavailable');
    mock.failNext('server-error');
    mock.failNext('unreadable');
    await expect(mock.listMenuItems({})).rejects.toBeInstanceOf(NetworkError);
    await expect(mock.listMenuItems({})).rejects.toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    await expect(mock.listMenuItems({})).rejects.toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
    await expect(mock.listMenuItems({})).rejects.toBeInstanceOf(UnexpectedResponseError);
    await expect(mock.listMenuItems({})).resolves.toMatchObject({ page: { totalItems: 6 } });
    expect(mock.calls).toHaveLength(5);
  });

  it('stops when the request is cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(createMockMenuService({ items: menu, latencyMs: 10 }).listMenuItems({}, { signal: controller.signal })).rejects.toBeInstanceOf(
      RequestAbortedError,
    );
  });

  it('returns copies, so a caller cannot change the menu', async () => {
    const mock = createMockMenuService({ items: menu });
    const first = await mock.listMenuItems({});
    first.items[0]!.availablePortions = 999;
    expect((await mock.listMenuItems({})).items[0]!.availablePortions).toBe(menu[0]!.availablePortions);
  });

  it('serves sample items with the fields MenuItem requires in the contract', () => {
    for (const item of menu) {
      expect(Object.keys(item)).toEqual(expect.arrayContaining(['id', 'name', 'price', 'active', 'availablePortions', 'createdAt', 'updatedAt']));
      expect(Number.isInteger(item.availablePortions) && item.availablePortions >= 0).toBe(true);
      expect(item.price).toBeGreaterThanOrEqual(0);
    }
  });
});
