import { describe, expect, it } from 'vitest';
import type { Recipe } from '../types';
import { createMockRecipesService } from './mockRecipesService';

const SOUP = '00000000-0000-4000-8000-000000000101';
const SALAD = '00000000-0000-4000-8000-000000000102';
const TOMATO = '00000000-0000-4000-8000-000000000001';
const LETTUCE = '00000000-0000-4000-8000-000000000002';

function version(menuItemId: string, menuItemName: string, n: number, current: boolean, ingredientId: string): Recipe {
  return {
    menuItemId,
    menuItemName,
    version: n,
    current,
    lines: [{ ingredientId, ingredientName: ingredientId === TOMATO ? 'Tomato' : 'Lettuce', unit: 'g', quantity: 100 * n }],
    updatedAt: `2026-12-0${n}T09:00:00Z`,
  };
}

const versions = [
  version(SOUP, 'Tomato Soup', 1, false, TOMATO),
  version(SOUP, 'Tomato Soup', 2, true, TOMATO),
  version(SALAD, 'Salad', 1, true, LETTUCE),
];

describe('createMockRecipesService', () => {
  it('lists only current versions, with page metadata', async () => {
    const service = createMockRecipesService({ versions });
    const page = await service.listRecipes({ page: 1, size: 1 });
    expect(page.items.map((recipe) => [recipe.menuItemName, recipe.version])).toEqual([['Tomato Soup', 2]]);
    expect(page.page).toEqual({ number: 1, size: 1, totalItems: 2, totalPages: 2 });
  });

  it('filters by ingredientId', async () => {
    const service = createMockRecipesService({ versions });
    const page = await service.listRecipes({ page: 1, size: 20, ingredientId: LETTUCE });
    expect(page.items.map((recipe) => recipe.menuItemName)).toEqual(['Salad']);
  });

  it('returns the current recipe, and 404 for an unknown menu item', async () => {
    const service = createMockRecipesService({ versions });
    await expect(service.getRecipe(SOUP)).resolves.toMatchObject({ version: 2, current: true });
    await expect(service.getRecipe('00000000-0000-4000-8000-000000000999')).rejects.toMatchObject({ status: 404, code: 'RESOURCE_NOT_FOUND' });
  });

  it('lists versions newest first', async () => {
    const service = createMockRecipesService({ versions });
    const page = await service.listRecipeVersions(SOUP, { page: 1, size: 20 });
    expect(page.items.map((recipe) => recipe.version)).toEqual([2, 1]);
  });

  it('rejects an invalid page size like the API', async () => {
    const service = createMockRecipesService({ versions });
    await expect(service.listRecipes({ page: 1, size: 0 })).rejects.toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
  });

  it('returns copies, so callers cannot change its data', async () => {
    const service = createMockRecipesService({ versions });
    const recipe = await service.getRecipe(SOUP);
    recipe.lines[0]!.quantity = 1;
    expect((await service.getRecipe(SOUP)).lines[0]!.quantity).toBe(200);
  });
});
