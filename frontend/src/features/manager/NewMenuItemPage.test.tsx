import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { InventoryService } from '../../api/inventoryService';
import type { MenuService } from '../../api/menuService';
import type { RecipesService } from '../../api/recipesService';
import type { InventoryItem, MenuItem, MenuItemCreate, Problem, Recipe } from '../../api/types';
import { NewMenuItemPage } from './NewMenuItemPage';

// New menu item (scr-06c, scr-06e, scr-06f) with controlled services. They show what the screen
// sends and how it reacts; they are not API integration tests.

const RICE = '00000000-0000-4000-8000-000000000101';
const OIL = '00000000-0000-4000-8000-000000000102';
const CREATED_ID = '00000000-0000-4000-8000-000000000301';

function stockRow(id: string, name: string, unit: 'g' | 'ml', active = true): InventoryItem {
  return {
    ingredientId: id,
    ingredientName: name,
    ingredientActive: active,
    unit,
    onHand: 1000,
    reserved: 0,
    available: 1000,
    lowStockThreshold: 0,
    lowStock: false,
    updatedAt: '2026-12-10T09:00:00Z',
  };
}

function problem(status: number, code: string, extra: Partial<Problem> = {}) {
  return new ApiProblemError(status, { type: 'about:blank', title: code, status, code, ...extra });
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(options: { connected?: boolean } = {}) {
  let rows = [stockRow(RICE, 'Rice', 'g'), stockRow(OIL, 'Olive oil', 'ml')];
  const inventory = {
    listInventory: vi.fn(async () => ({ items: rows, page: { number: 1, size: 100, totalItems: rows.length, totalPages: 1 } })),
    listMovements: vi.fn(),
  } as unknown as InventoryService;
  const created: MenuItem = {
    id: CREATED_ID,
    name: 'Rice Bowl',
    description: 'Rice prepared to order.',
    price: 90,
    active: true,
    availablePortions: 10,
    createdAt: '2026-12-10T09:00:00Z',
    updatedAt: '2026-12-10T09:00:00Z',
  };
  const answers: Array<() => Promise<MenuItem>> = [];
  const createMenuItem = vi.fn((input: MenuItemCreate) => {
    void input;
    const next = answers.shift();
    return next ? next() : Promise.resolve(created);
  });
  const menu: MenuService = {
    listMenuItems: vi.fn(),
    ...(options.connected === false ? {} : { createMenuItem }),
  };
  const recipe: Recipe = {
    menuItemId: CREATED_ID,
    menuItemName: 'Rice Bowl',
    version: 1,
    current: true,
    lines: [{ ingredientId: RICE, ingredientName: 'Rice', unit: 'g', quantity: 100 }],
    updatedAt: '2026-12-10T09:00:00Z',
  };
  const recipes = { getRecipe: vi.fn(async () => recipe) } as unknown as RecipesService;
  const user = userEvent.setup();
  render(<NewMenuItemPage recipes={recipes} menu={menu} inventory={inventory} />);
  return {
    user,
    createMenuItem,
    recipes,
    answers,
    setRows: (next: InventoryItem[]) => (rows = next),
  };
}

const nameField = () => screen.getByLabelText('Name *');
const priceField = () => screen.getByLabelText('Price (TRY) *');

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('option', { name: 'Rice (g)' });
  await user.type(nameField(), ' Rice Bowl ');
  await user.type(priceField(), '90.00');
  await user.type(screen.getByLabelText('Description (optional)'), 'Rice prepared to order.');
  await user.selectOptions(screen.getByLabelText('Ingredient 1'), RICE);
  await user.type(screen.getByLabelText('Quantity per portion'), '100');
}

afterEach(() => {
  window.location.hash = '';
});

describe('NewMenuItemPage', () => {
  it('shows Menu details, the fixed Active status and one empty recipe line (scr-06c)', async () => {
    setup();
    expect(screen.getByRole('heading', { level: 1, name: 'New menu item' })).toBeInTheDocument();
    expect(screen.getByText('Yes')).toBeInTheDocument();
    expect(screen.getByText('Available for new orders when active.')).toBeInTheDocument();
    expect(screen.getByText('At least one ingredient is required. The initial recipe is version 1.')).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Olive oil (ml)' })).toBeInTheDocument();
    expect(nameField()).toHaveFocus();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('checks the fields before sending and moves focus to the first error', async () => {
    const { user, createMenuItem } = setup();
    await screen.findByRole('option', { name: 'Rice (g)' });
    await user.click(screen.getByRole('button', { name: 'Create menu item' }));

    expect(screen.getByText('Name is required.')).toBeInTheDocument();
    expect(screen.getByText('Price is required.')).toBeInTheDocument();
    expect(screen.getByText('Choose an ingredient.')).toBeInTheDocument();
    expect(screen.getByText('Quantity per portion must be greater than 0.')).toBeInTheDocument();
    expect(nameField()).toHaveFocus();
    expect(nameField()).toHaveAttribute('aria-invalid', 'true');
    expect(createMenuItem).not.toHaveBeenCalled();
  });

  it('shows the scr-06f message for a quantity of 0 and requires at least one line', async () => {
    const { user, createMenuItem } = setup();
    await fillValidForm(user);
    const quantity = screen.getByLabelText('Quantity per portion');
    await user.clear(quantity);
    await user.type(quantity, '0');
    await user.click(screen.getByRole('button', { name: 'Create menu item' }));
    expect(screen.getByText('Quantity per portion must be greater than 0.')).toBeInTheDocument();
    expect(quantity).toHaveFocus();

    await user.click(screen.getByRole('button', { name: /Remove ingredient 1/ }));
    await user.click(screen.getByRole('button', { name: 'Create menu item' }));
    expect(screen.getByRole('alert')).toHaveTextContent('At least one ingredient is required.');
    expect(screen.getByRole('button', { name: '+ Add ingredient' })).toHaveFocus();
    expect(createMenuItem).not.toHaveBeenCalled();
  });

  it('offers each active ingredient once and shows the unit of the chosen one', async () => {
    const { user } = setup();
    await screen.findByRole('option', { name: 'Rice (g)' });
    await user.selectOptions(screen.getByLabelText('Ingredient 1'), RICE);
    expect(screen.getByText('Unit').parentElement).toHaveTextContent('Unit g');
    await user.click(screen.getByRole('button', { name: '+ Add ingredient' }));
    const second = screen.getByLabelText('Ingredient 2');
    expect(second).toHaveFocus();
    expect(within(second).queryByRole('option', { name: 'Rice (g)' })).not.toBeInTheDocument();
    expect(within(second).getByRole('option', { name: 'Olive oil (ml)' })).toBeInTheDocument();
  });

  it('creates the item with active true and shows the saved item and its initial recipe (scr-06e)', async () => {
    const { user, createMenuItem, answers, recipes } = setup();
    const answer = deferred<MenuItem>();
    answers.push(() => answer.promise);
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: 'Create menu item' }));

    const busy = screen.getByRole('button', { name: 'Creating…' });
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '+ Add ingredient' })).toBeDisabled();
    expect(nameField()).toHaveAttribute('readonly');
    await user.click(busy);
    expect(createMenuItem).toHaveBeenCalledTimes(1);
    expect(createMenuItem.mock.calls[0]![0]).toEqual({
      name: 'Rice Bowl',
      description: 'Rice prepared to order.',
      price: 90,
      active: true,
      recipe: { lines: [{ ingredientId: RICE, quantity: 100 }] },
    });

    answer.resolve({
      id: CREATED_ID,
      name: 'Rice Bowl',
      description: 'Rice prepared to order.',
      price: 90,
      active: true,
      availablePortions: 10,
      createdAt: '2026-12-10T09:00:00Z',
      updatedAt: '2026-12-10T09:00:00Z',
    });
    const heading = await screen.findByRole('heading', { level: 2, name: /Rice Bowl/ });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveTextContent('Rice Bowl Active 90.00 TRY');
    expect(screen.getByText('Rice prepared to order.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Initial recipe - v1' })).toBeInTheDocument();
    expect(screen.getByText('100 g per portion')).toBeInTheDocument();
    expect(recipes.getRecipe).toHaveBeenCalledWith(CREATED_ID, expect.anything());
    expect(screen.getByRole('link', { name: 'Back to recipes' })).toHaveAttribute('href', '#/manager/recipes');

    await user.click(screen.getByRole('button', { name: 'New menu item' }));
    expect(screen.getByLabelText('Name *')).toHaveValue('');
  });

  it('puts 422 field errors under the fields and the recipe line, and keeps the values', async () => {
    const { user, answers } = setup();
    answers.push(() =>
      Promise.reject(
        problem(422, 'VALIDATION_FAILED', {
          errors: [
            { field: 'price', message: 'price must be a multiple of 0.01' },
            { field: 'recipe.lines[0].quantity', message: 'quantity is too large' },
          ],
        }),
      ),
    );
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: 'Create menu item' }));

    expect(await screen.findByText('price must be a multiple of 0.01')).toBeInTheDocument();
    expect(screen.getByText('quantity is too large')).toBeInTheDocument();
    await waitFor(() => expect(priceField()).toHaveFocus());
    expect(nameField()).toHaveValue(' Rice Bowl ');
    expect(screen.getByRole('button', { name: 'Create menu item' })).not.toHaveAttribute('aria-disabled');
  });

  it('marks a line whose ingredient became inactive after 422 INGREDIENT_INACTIVE', async () => {
    const { user, answers, setRows } = setup();
    answers.push(() => Promise.reject(problem(422, 'INGREDIENT_INACTIVE', { detail: 'Not usable: rice.' })));
    await fillValidForm(user);
    setRows([stockRow(OIL, 'Olive oil', 'ml')]);
    await user.click(screen.getByRole('button', { name: 'Create menu item' }));

    expect(await screen.findByText('This ingredient is inactive. Choose another one.')).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The menu item was not created.');
    expect(alert).toHaveTextContent('INGREDIENT_INACTIVE');
    expect(screen.getByLabelText('Ingredient 1')).toHaveValue(RICE);
  });

  it('keeps the form after no answer and says a repeat may create a second item', async () => {
    const { user, answers } = setup();
    answers.push(() => Promise.reject(new NetworkError('Network request failed')));
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: 'Create menu item' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The menu item may have been created.');
    expect(alert).toHaveTextContent('creating it again may add a second menu item');
    expect(nameField()).toHaveValue(' Rice Bowl ');
    expect(screen.getByRole('button', { name: 'Create menu item' })).toHaveFocus();
  });

  it('shows the server text and code of a 403', async () => {
    const { user, answers } = setup();
    answers.push(() => Promise.reject(problem(403, 'FORBIDDEN', { detail: 'Only managers can create menu items.' })));
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: 'Create menu item' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Only managers can create menu items.');
    expect(alert).toHaveTextContent('FORBIDDEN');
  });

  it('goes back to Recipes on Cancel', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(window.location.hash).toBe('#/manager/recipes'));
  });

  it('says it is not connected when the menu service cannot create items (mock mode)', () => {
    setup({ connected: false });
    expect(screen.getByText("New menu item isn't connected in this build.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create menu item' })).not.toBeInTheDocument();
  });
});
