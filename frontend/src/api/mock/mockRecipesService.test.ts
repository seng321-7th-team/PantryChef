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

describe('createMockRecipesService.replaceRecipe', () => {
  const OLIVE_OIL = '00000000-0000-4000-8000-000000000003';
  const ingredients = [
    { id: TOMATO, name: 'Tomato', unit: 'g' as const, active: true },
    { id: LETTUCE, name: 'Lettuce', unit: 'g' as const, active: true },
    { id: OLIVE_OIL, name: 'Olive oil', unit: 'ml' as const, active: false },
  ];

  it('publishes the next version as current and keeps the older ones', async () => {
    const service = createMockRecipesService({ versions, ingredients, now: () => new Date('2026-12-08T10:00:00Z') });
    const saved = await service.replaceRecipe(SOUP, { lines: [{ ingredientId: TOMATO, quantity: 250 }, { ingredientId: LETTUCE, quantity: 20 }] });
    expect(saved).toMatchObject({ version: 3, current: true, updatedAt: '2026-12-08T10:00:00.000Z' });
    expect(saved.lines).toEqual([
      { ingredientId: TOMATO, ingredientName: 'Tomato', unit: 'g', quantity: 250 },
      { ingredientId: LETTUCE, ingredientName: 'Lettuce', unit: 'g', quantity: 20 },
    ]);
    expect((await service.getRecipe(SOUP)).version).toBe(3);
    const history = await service.listRecipeVersions(SOUP, { page: 1, size: 20 });
    expect(history.items.map((recipe) => [recipe.version, recipe.current])).toEqual([[3, true], [2, false], [1, false]]);
  });

  it('rejects the lines the backend DTO rejects with 422 VALIDATION_FAILED', async () => {
    const service = createMockRecipesService({ versions, ingredients });
    await expect(service.replaceRecipe(SOUP, { lines: [] })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      problem: { errors: [{ field: 'lines' }] },
    });
    await expect(service.replaceRecipe(SOUP, { lines: [{ ingredientId: TOMATO, quantity: 0 }] })).rejects.toMatchObject({
      problem: { errors: [{ field: 'lines[0].quantity' }] },
    });
    await expect(
      service.replaceRecipe(SOUP, { lines: [{ ingredientId: TOMATO, quantity: 1 }, { ingredientId: TOMATO.toUpperCase(), quantity: 2 }] }),
    ).rejects.toMatchObject({ problem: { errors: [{ field: 'lines' }] } });
  });

  it('rejects an inactive or unknown ingredient with 422 INGREDIENT_INACTIVE and an unknown menu item with 404', async () => {
    const service = createMockRecipesService({ versions, ingredients });
    await expect(service.replaceRecipe(SOUP, { lines: [{ ingredientId: OLIVE_OIL, quantity: 5 }] })).rejects.toMatchObject({
      status: 422,
      code: 'INGREDIENT_INACTIVE',
    });
    await expect(
      service.replaceRecipe(SOUP, { lines: [{ ingredientId: '00000000-0000-4000-8000-000000000999', quantity: 5 }] }),
    ).rejects.toMatchObject({ code: 'INGREDIENT_INACTIVE' });
    await expect(service.replaceRecipe('00000000-0000-4000-8000-000000000999', { lines: [{ ingredientId: TOMATO, quantity: 5 }] })).rejects.toMatchObject({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
    });
    expect((await service.getRecipe(SOUP)).version).toBe(2);
  });
});
