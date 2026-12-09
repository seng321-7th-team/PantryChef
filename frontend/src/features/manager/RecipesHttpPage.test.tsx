import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { ListRecipesQuery, ListRecipeVersionsQuery, RecipesService } from '../../api/recipesService';
import type { Recipe, RecipePage } from '../../api/types';
import { RecipesHttpPage } from './RecipesHttpPage';

// The http-mode Recipes screen with a scripted RecipesService: each request waits until the test
// answers it. No HTTP client or API is involved.

interface Pending<Q, T> {
  query: Q;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function scripted() {
  const lists: Array<Pending<ListRecipesQuery, RecipePage>> = [];
  const recipes: Array<Pending<string, Recipe>> = [];
  const versions: Array<Pending<{ menuItemId: string } & ListRecipeVersionsQuery, RecipePage>> = [];
  const service: RecipesService = {
    listRecipes: (query) => new Promise((resolve, reject) => lists.push({ query, resolve, reject })),
    getRecipe: (menuItemId) => new Promise((resolve, reject) => recipes.push({ query: menuItemId, resolve, reject })),
    listRecipeVersions: (menuItemId, query) =>
      new Promise((resolve, reject) => versions.push({ query: { menuItemId, ...query }, resolve, reject })),
    replaceRecipe: () => Promise.reject(new Error('Edit recipe is not used by these read tests')),
  };
  return { service, lists, recipes, versions };
}

const SOUP = '00000000-0000-4000-8000-000000000101';
const SALAD = '00000000-0000-4000-8000-000000000102';
const manager = { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' };

function recipe(menuItemId: string, menuItemName: string, version: number, current = true): Recipe {
  return {
    menuItemId,
    menuItemName,
    version,
    current,
    updatedBy: manager,
    lines: [{ ingredientId: `${menuItemId}-i`, ingredientName: menuItemName === 'Tomato Soup' ? 'Tomato' : 'Lettuce', unit: 'g', quantity: 300 }],
    updatedAt: '2026-12-07T09:00:00Z',
  };
}

const soup = recipe(SOUP, 'Tomato Soup', 2);
const salad = recipe(SALAD, 'Garden Salad', 1);

function pageOf(items: Recipe[], number = 1, size = 50, totalItems = items.length): RecipePage {
  return { items, page: { number, size, totalItems, totalPages: Math.ceil(totalItems / size) } };
}

const problem = (status: number, code: string) => new ApiProblemError(status, { type: 'about:blank', title: code, status, code });

async function answer<T>(pending: { resolve: (value: T) => void }, value: T) {
  await act(async () => pending.resolve(value));
}

async function fail(pending: { reject: (error: unknown) => void }, error: unknown) {
  await act(async () => pending.reject(error));
}

function menuItems() {
  return screen.getByRole('region', { name: 'Menu items' });
}

describe('RecipesHttpPage (http mode)', () => {
  it('loads the list, then the first recipe and its versions', async () => {
    const { service, lists, recipes, versions } = scripted();
    render(<RecipesHttpPage service={service} />);
    expect(screen.getByText('Loading recipes…')).toBeInTheDocument();
    expect(lists[0]!.query).toEqual({ page: 1, size: 50 });

    await answer(lists[0]!, pageOf([soup, salad]));
    expect(within(menuItems()).getByRole('button', { name: /Tomato Soup/ })).toHaveAttribute('aria-pressed', 'true');
    expect(recipes[0]!.query).toBe(SOUP);
    expect(versions[0]!.query).toEqual({ menuItemId: SOUP, page: 1, size: 20 });
    expect(screen.getByText('Loading the recipe…')).toBeInTheDocument();
    expect(screen.getByText('Loading the version history…')).toBeInTheDocument();

    await answer(recipes[0]!, soup);
    await answer(versions[0]!, pageOf([soup, recipe(SOUP, 'Tomato Soup', 1, false)], 1, 20));
    const details = screen.getByRole('region', { name: 'Recipe' });
    expect(within(details).getByRole('heading', { name: /Tomato Soup/ })).toHaveTextContent('Current: v2');
    expect(within(details).getByRole('rowheader', { name: 'Tomato' })).toBeInTheDocument();
    expect(within(details).getByText('300')).toBeInTheDocument();
    const history = screen.getByRole('region', { name: 'Version history' });
    expect(within(history).getAllByRole('listitem')).toHaveLength(2);
    expect(within(history).getByText('Kept by existing orders created with v1')).toBeInTheDocument();
  });

  it('loads another recipe when a menu item is selected', async () => {
    const { service, lists, recipes, versions } = scripted();
    const user = userEvent.setup();
    render(<RecipesHttpPage service={service} />);
    await answer(lists[0]!, pageOf([soup, salad]));

    await user.click(within(menuItems()).getByRole('button', { name: /Garden Salad/ }));
    expect(recipes.at(-1)!.query).toBe(SALAD);
    expect(versions.at(-1)!.query).toEqual({ menuItemId: SALAD, page: 1, size: 20 });
    await answer(recipes.at(-1)!, salad);
    expect(within(screen.getByRole('region', { name: 'Recipe' })).getByRole('rowheader', { name: 'Lettuce' })).toBeInTheDocument();
  });

  it('keeps New menu item and Edit recipe disabled', async () => {
    const { service, lists, recipes } = scripted();
    render(<RecipesHttpPage service={service} />);
    await answer(lists[0]!, pageOf([soup]));
    await answer(recipes[0]!, soup);
    expect(screen.getByRole('button', { name: 'New menu item' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Edit recipe' })).toBeDisabled();
  });

  it('shows an empty list without loading details', async () => {
    const { service, lists, recipes } = scripted();
    render(<RecipesHttpPage service={service} />);
    await answer(lists[0]!, pageOf([]));
    expect(screen.getByText('No recipes yet.')).toBeInTheDocument();
    expect(recipes).toHaveLength(0);
  });

  it('shows an error with Retry, and loads on Retry', async () => {
    const { service, lists } = scripted();
    const user = userEvent.setup();
    render(<RecipesHttpPage service={service} />);
    await fail(lists[0]!, new NetworkError());
    const alert = within(menuItems()).getByRole('alert');
    expect(alert).toHaveTextContent("Recipes couldn't be loaded.");

    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    await answer(lists[1]!, pageOf([soup]));
    expect(within(menuItems()).getByRole('button', { name: /Tomato Soup/ })).toBeInTheDocument();
  });

  it.each([
    [401, 'UNAUTHENTICATED', 'Your session has ended.'],
    [403, 'FORBIDDEN', "You don't have access to recipes."],
  ])('shows %i without Retry', async (status, code, title) => {
    const { service, lists } = scripted();
    render(<RecipesHttpPage service={service} />);
    await fail(lists[0]!, problem(status, code));
    expect(screen.getByRole('alert')).toHaveTextContent(title);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('shows a failed recipe read with Retry, and the server text of a 404', async () => {
    const { service, lists, recipes } = scripted();
    const user = userEvent.setup();
    render(<RecipesHttpPage service={service} />);
    await answer(lists[0]!, pageOf([soup]));
    await fail(recipes[0]!, new ApiProblemError(404, { type: 'about:blank', title: 'Not found', status: 404, code: 'RESOURCE_NOT_FOUND', detail: 'No current recipe.' }));
    const details = screen.getByRole('region', { name: 'Recipe' });
    expect(within(details).getByRole('alert')).toHaveTextContent("This recipe couldn't be loaded.");
    expect(within(details).getByRole('alert')).toHaveTextContent('No current recipe.');

    await user.click(within(details).getByRole('button', { name: 'Retry' }));
    await answer(recipes[1]!, soup);
    expect(within(details).getByRole('rowheader', { name: 'Tomato' })).toBeInTheDocument();
  });

  it('pages the list, and keeps it with a warning when a later page fails', async () => {
    const { service, lists } = scripted();
    const user = userEvent.setup();
    render(<RecipesHttpPage service={service} />);
    await answer(lists[0]!, pageOf([soup], 1, 50, 51));
    expect(within(menuItems()).getByText('Page 1 of 2')).toBeInTheDocument();
    expect(within(menuItems()).getByRole('button', { name: 'Previous' })).toBeDisabled();

    await user.click(within(menuItems()).getByRole('button', { name: 'Next' }));
    expect(lists[1]!.query).toEqual({ page: 2, size: 50 });
    await fail(lists[1]!, new NetworkError());
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent('The list shows the last recipes that were loaded.');
    expect(within(menuItems()).getByRole('button', { name: /Tomato Soup/ })).toBeInTheDocument();
  });

  it('pages the version history with Newer and Older', async () => {
    const { service, lists, versions } = scripted();
    const user = userEvent.setup();
    render(<RecipesHttpPage service={service} />);
    await answer(lists[0]!, pageOf([soup]));
    await answer(versions[0]!, pageOf([soup], 1, 20, 21));
    const history = screen.getByRole('region', { name: 'Version history' });
    expect(within(history).getByRole('button', { name: 'Newer' })).toBeDisabled();

    await user.click(within(history).getByRole('button', { name: 'Older' }));
    expect(versions[1]!.query).toEqual({ menuItemId: SOUP, page: 2, size: 20 });
  });
});
