import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, NetworkError, UnexpectedResponseError } from './errors';
import { createHttpRecipesService } from './httpRecipesService';
import type { Recipe, RecipePage } from './types';

// The HTTP adapter with scripted fetch answers; no API is called.

const MENU_ITEM = '00000000-0000-4000-8000-000000000101';

const recipe: Recipe = {
  menuItemId: MENU_ITEM,
  menuItemName: 'Tomato Soup',
  version: 2,
  current: true,
  updatedBy: { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' },
  lines: [{ ingredientId: '00000000-0000-4000-8000-000000000001', ingredientName: 'Tomato', unit: 'g', quantity: 300 }],
  updatedAt: '2026-12-07T09:00:00Z',
};

const recipePage: RecipePage = { items: [recipe], page: { number: 1, size: 50, totalItems: 1, totalPages: 1 } };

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
  const service = createHttpRecipesService({ baseUrl: '/v1', getAccessToken: () => 'jwt', onUnauthorized, fetchImpl });
  const sent = () => {
    const [input, init] = fetchImpl.mock.calls[0]!;
    return { url: String(input), method: init?.method, authorization: new Headers(init?.headers).get('Authorization') };
  };
  return { service, onUnauthorized, sent };
}

describe('createHttpRecipesService', () => {
  it('reads GET /recipes with page and size and the session token', async () => {
    const { service, sent } = setup(() => json(recipePage));
    await expect(service.listRecipes({ page: 1, size: 50 })).resolves.toEqual(recipePage);
    expect(sent()).toEqual({ url: '/v1/recipes?page=1&size=50', method: 'GET', authorization: 'Bearer jwt' });
  });

  it('sends ingredientId only when it is set', async () => {
    const { service, sent } = setup(() => json(recipePage));
    await service.listRecipes({ page: 2, size: 10, ingredientId: '00000000-0000-4000-8000-000000000001' });
    expect(sent().url).toBe('/v1/recipes?page=2&size=10&ingredientId=00000000-0000-4000-8000-000000000001');
  });

  it('reads GET /recipes/{menuItemId}', async () => {
    const { service, sent } = setup(() => json(recipe));
    await expect(service.getRecipe(MENU_ITEM)).resolves.toEqual(recipe);
    expect(sent()).toEqual({ url: `/v1/recipes/${MENU_ITEM}`, method: 'GET', authorization: 'Bearer jwt' });
  });

  it('reads GET /recipes/{menuItemId}/versions with page and size', async () => {
    const versions: RecipePage = { items: [recipe, { ...recipe, version: 1, current: false }], page: { number: 1, size: 20, totalItems: 2, totalPages: 1 } };
    const { service, sent } = setup(() => json(versions));
    await expect(service.listRecipeVersions(MENU_ITEM, { page: 1, size: 20 })).resolves.toEqual(versions);
    expect(sent().url).toBe(`/v1/recipes/${MENU_ITEM}/versions?page=1&size=20`);
  });

  it('encodes the menu item id in the path', async () => {
    const { service, sent } = setup(() => json(recipe));
    await service.getRecipe('a/b?c');
    expect(sent().url).toBe('/v1/recipes/a%2Fb%3Fc');
  });

  it('passes a 401 to the session handler and rejects a 403 and a 404 without it', async () => {
    const unauthorized = setup(() => problem(401, 'UNAUTHENTICATED'));
    await expect(unauthorized.service.listRecipes({ page: 1, size: 50 })).rejects.toBeInstanceOf(ApiProblemError);
    expect(unauthorized.onUnauthorized).toHaveBeenCalledTimes(1);

    const forbidden = setup(() => problem(403, 'FORBIDDEN'));
    await expect(forbidden.service.listRecipes({ page: 1, size: 50 })).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(forbidden.onUnauthorized).not.toHaveBeenCalled();

    const missing = setup(() => problem(404, 'RESOURCE_NOT_FOUND'));
    await expect(missing.service.getRecipe(MENU_ITEM)).rejects.toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
  });

  it('turns a failed fetch into a NetworkError', async () => {
    const { service } = setup(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(service.listRecipes({ page: 1, size: 50 })).rejects.toBeInstanceOf(NetworkError);
  });

  it.each([
    ['a list without page metadata', () => json({ items: [] })],
    ['a list without items', () => json({ page: recipePage.page })],
  ])('rejects %s as an unreadable answer', async (_label, answer) => {
    const { service } = setup(answer);
    await expect(service.listRecipes({ page: 1, size: 50 })).rejects.toBeInstanceOf(UnexpectedResponseError);
  });

  it('rejects a recipe without lines as an unreadable answer', async () => {
    const { service } = setup(() => json({ menuItemId: MENU_ITEM, menuItemName: 'Tomato Soup', version: 1 }));
    await expect(service.getRecipe(MENU_ITEM)).rejects.toBeInstanceOf(UnexpectedResponseError);
  });
});
