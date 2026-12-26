import {
  PERFORMANCE_FIXTURE_CONFIG as config,
  preparePerformanceCatalog,
  preparePerformanceIngredient,
} from './final-performance-fixtures';
import type { createApiClient } from './final-demo-seed';

function createFixtureApi() {
  const ingredient: {
    id: string;
    name: string;
    unit: string;
    lowStockThreshold: number;
    active: boolean;
  } = {
    id: 'ingredient-1',
    name: config.ingredientName,
    unit: 'g',
    lowStockThreshold: 200,
    active: true,
  };

  const state = {
    ingredients: [] as typeof ingredient[],
    menus: [] as {
      id: string;
      name: string;
      price: number;
      active: boolean;
    }[],
    onHand: 0,
    reserved: 0,
    movementCount: 0,
    ingredientPages: 1,
    menuPages: 1,
    recipeVersion: 1,
  };

  const get = jest.fn((path: string) => {
    if (path.startsWith('/ingredients?')) {
      return {
        items: state.ingredients,
        page: { totalPages: state.ingredientPages },
      };
    }

    if (path.endsWith('/stock')) {
      return {
        onHand: state.onHand,
        reserved: state.reserved,
        available: state.onHand - state.reserved,
      };
    }

    if (path.startsWith('/inventory/movements?')) {
      return {
        items: [],
        page: { totalItems: state.movementCount },
      };
    }

    if (path.startsWith('/menu-items?')) {
      const search = new URLSearchParams(
        path.split('?')[1],
      ).get('search');

      return {
        items: state.menus.filter(
          (menu) => menu.name === search,
        ),
        page: { totalPages: state.menuPages },
      };
    }

    if (path.startsWith('/recipes/')) {
      return {
        menuItemId: path.split('/').pop(),
        version: state.recipeVersion,
        current: true,
        lines: [{
          ingredientId: ingredient.id,
          quantity: 100,
        }],
      };
    }

    throw new Error(`Unexpected GET ${path}`);
  });

  const post = jest.fn((
    path: string,
    body: Record<string, unknown>,
  ) => {
    if (path === '/ingredients') {
      state.ingredients.push({ ...ingredient });
      return ingredient;
    }

    if (path === '/inventory/adjustments') {
      state.onHand += Number(body.quantityDelta);
      state.movementCount++;
      return {};
    }

    if (path === '/menu-items') {
      const menu = {
        id: `menu-${state.menus.length + 1}`,
        name: String(body.name),
        price: Number(body.price),
        active: Boolean(body.active),
      };

      state.menus.push(menu);
      return menu;
    }

    throw new Error(`Unexpected POST ${path}`);
  });

  const api = {
    get,
    post,
    patch: jest.fn(),
    deactivate: jest.fn(),
  } as unknown as Awaited<ReturnType<typeof createApiClient>>;

  return { api, state, ingredient, get, post };
}

describe('S4-11 performance catalog preparation', () => {
  it('creates the reference ingredient and all 19 menus', async () => {
    const { api, state, post } = createFixtureApi();

    const result = await preparePerformanceCatalog(api);

    expect(result.ingredientId).toBe('ingredient-1');
    expect(result.menuItemIds).toHaveLength(19);
    expect(new Set(result.menuItemIds).size).toBe(19);

    expect(state.ingredients).toHaveLength(1);
    expect(state.menus).toHaveLength(19);
    expect(state.onHand).toBe(100000);
    expect(state.movementCount).toBe(1);

    expect(post).toHaveBeenCalledWith('/ingredients', {
      name: config.ingredientName,
      unit: 'g',
      lowStockThreshold: 200,
    });

    expect(post).toHaveBeenCalledWith(
      '/inventory/adjustments',
      {
        ingredientId: 'ingredient-1',
        quantityDelta: 100000,
        reason: 'INITIAL_STOCK',
        note: 'Final Sprint performance fixture opening stock',
      },
    );

    expect(post).toHaveBeenCalledWith('/menu-items', {
      name: 'S4 Performance Menu 001',
      price: 80,
      active: true,
      recipe: {
        lines: [{
          ingredientId: 'ingredient-1',
          quantity: 100,
        }],
      },
    });
  });

  it('reuses the completed catalog without new writes', async () => {
    const { api, state, post } = createFixtureApi();

    const first = await preparePerformanceCatalog(api);

    state.onHand = 50000;
    state.movementCount = 1001;

    post.mockClear();

    const second = await preparePerformanceCatalog(api);

    expect(second).toEqual(first);
    expect(post).not.toHaveBeenCalled();
    expect(state.onHand).toBe(50000);
    expect(state.movementCount).toBe(1001);
  });

  it('rejects ambiguous ingredient search results', async () => {
    const { api, state, post } = createFixtureApi();

    state.ingredientPages = 2;

    await expect(
      preparePerformanceIngredient(api),
    ).rejects.toThrow('Ambiguous performance ingredient');

    expect(post).not.toHaveBeenCalled();
  });

  it('rejects duplicate reference ingredients', async () => {
    const { api, state, ingredient, post } = createFixtureApi();

    state.ingredients.push(
      ingredient,
      { ...ingredient, id: 'duplicate' },
    );

    await expect(
      preparePerformanceIngredient(api),
    ).rejects.toThrow('Ambiguous performance ingredient');

    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    { name: config.ingredientName.toLowerCase() },
    { unit: 'ml' },
    { lowStockThreshold: 999 },
    { active: false },
  ])('rejects conflicting ingredient attributes: %j', async (change) => {
    const { api, state, ingredient, post } = createFixtureApi();

    state.ingredients.push({ ...ingredient, ...change });

    await expect(
      preparePerformanceIngredient(api),
    ).rejects.toThrow('Performance ingredient definition conflict');

    expect(post).not.toHaveBeenCalled();
  });

  it('does not initialize stock when movements already exist', async () => {
    const { api, state, ingredient, post } = createFixtureApi();

    state.ingredients.push(ingredient);
    state.movementCount = 1;

    await expect(
      preparePerformanceIngredient(api),
    ).resolves.toBe(ingredient.id);

    expect(post).not.toHaveBeenCalled();
  });

  it('rejects ambiguous menu pagination', async () => {
    const { api, state } = createFixtureApi();

    state.menuPages = 2;

    await expect(
      preparePerformanceCatalog(api),
    ).rejects.toThrow('Ambiguous performance menu');
  });

  it('rejects duplicate menu records', async () => {
    const { api, state } = createFixtureApi();

    await preparePerformanceCatalog(api);

    state.menus.push({
      ...state.menus[0],
      id: 'duplicate-menu',
    });

    await expect(
      preparePerformanceCatalog(api),
    ).rejects.toThrow('Ambiguous performance menu');
  });

  it('rejects conflicting menu prices', async () => {
    const { api, state, post } = createFixtureApi();

    await preparePerformanceCatalog(api);

    state.menus[0].price = 99;
    post.mockClear();

    await expect(
      preparePerformanceCatalog(api),
    ).rejects.toThrow('Performance menu conflict');

    expect(post).not.toHaveBeenCalled();
  });

  it('rejects an unexpected recipe version', async () => {
    const { api, state, post } = createFixtureApi();

    await preparePerformanceCatalog(api);

    state.recipeVersion = 2;
    post.mockClear();

    await expect(
      preparePerformanceCatalog(api),
    ).rejects.toThrow('Performance menu conflict');

    expect(post).not.toHaveBeenCalled();
  });
});
