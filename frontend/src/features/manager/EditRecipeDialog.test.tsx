import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { InventoryService } from '../../api/inventoryService';
import { createMockInventoryService } from '../../api/mock/mockInventoryService';
import { createMockRecipesService, type MockRecipeIngredient } from '../../api/mock/mockRecipesService';
import type { RecipesService } from '../../api/recipesService';
import type { InventoryItem, Recipe } from '../../api/types';
import { RecipesHttpPage } from './RecipesHttpPage';

// Edit recipe on the http-mode Recipes screen, with the in-memory recipe and inventory mocks. They
// show what the screen sends and how it reacts; they are not API integration tests.

const SOUP = '00000000-0000-4000-8000-000000000101';
const TOMATO = '00000000-0000-4000-8000-000000000001';
const BASIL = '00000000-0000-4000-8000-000000000002';
const CREAM = '00000000-0000-4000-8000-000000000003';
const manager = { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' };

const ingredients: MockRecipeIngredient[] = [
  { id: TOMATO, name: 'Tomato', unit: 'g', active: true },
  { id: BASIL, name: 'Basil', unit: 'g', active: true },
  { id: CREAM, name: 'Cream', unit: 'ml', active: true },
];

function stockRow(ingredient: MockRecipeIngredient): InventoryItem {
  return {
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
    ingredientActive: ingredient.active,
    unit: ingredient.unit,
    onHand: 1000,
    reserved: 0,
    available: 1000,
    lowStockThreshold: 0,
    lowStock: false,
    updatedAt: '2026-12-08T09:00:00Z',
  };
}

const soupV1: Recipe = {
  menuItemId: SOUP,
  menuItemName: 'Tomato Soup',
  version: 1,
  current: true,
  updatedBy: manager,
  lines: [{ ingredientId: TOMATO, ingredientName: 'Tomato', unit: 'g', quantity: 300 }],
  updatedAt: '2026-12-07T09:00:00Z',
};

/** The mock recipe service behind spies; `fail` makes the next save reject before reaching it. */
function services(options: { inventory?: InventoryService } = {}) {
  const base = createMockRecipesService({ versions: [soupV1], ingredients, actor: manager });
  let failure: unknown = null;
  const service: RecipesService = {
    listRecipes: vi.fn(base.listRecipes),
    getRecipe: vi.fn(base.getRecipe),
    listRecipeVersions: vi.fn(base.listRecipeVersions),
    replaceRecipe: vi.fn(async (menuItemId, input, requestOptions) => {
      if (failure !== null) {
        const error = failure;
        failure = null;
        throw error;
      }
      return base.replaceRecipe(menuItemId, input, requestOptions);
    }),
  };
  const inventory = options.inventory ?? createMockInventoryService({ items: ingredients.map(stockRow) });
  return { service, inventory, failNext: (error: unknown) => (failure = error) };
}

async function openEditor(service: RecipesService, inventory: InventoryService) {
  const user = userEvent.setup();
  render(<RecipesHttpPage service={service} inventory={inventory} />);
  await within(await screen.findByRole('region', { name: 'Recipe' })).findByRole('rowheader', { name: 'Tomato' });
  await user.click(screen.getByRole('button', { name: 'Edit recipe' }));
  const dialog = document.querySelector('dialog')!;
  // The active ingredients have loaded once a line can choose Basil.
  await within(dialog).findByRole('option', { name: 'Basil (g)' });
  return { user, dialog };
}

const lines = (dialog: HTMLElement) => within(dialog).getAllByRole('listitem');
/** The quantity field of line `n` (from 1). */
const quantity = (dialog: HTMLElement, n: number) => within(lines(dialog)[n - 1]!).getByRole('spinbutton', { name: /^Quantity per portion/ });

describe('Edit recipe (http mode)', () => {
  it('changes a quantity, adds an ingredient, publishes the next version and shows it in the history', async () => {
    const { service, inventory } = services();
    const { user, dialog } = await openEditor(service, inventory);
    expect(within(dialog).getByRole('heading', { name: 'Edit recipe · Tomato Soup' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Ingredient 1')).toHaveValue(TOMATO);
    expect(quantity(dialog, 1)).toHaveValue(300);

    await user.clear(quantity(dialog, 1));
    await user.type(quantity(dialog, 1), '250');
    await user.click(within(dialog).getByRole('button', { name: '+ Add ingredient' }));
    await user.selectOptions(within(dialog).getByLabelText('Ingredient 2'), BASIL);
    await user.type(quantity(dialog, 2), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));

    expect(service.replaceRecipe).toHaveBeenCalledWith(SOUP, {
      lines: [
        { ingredientId: TOMATO, quantity: 250 },
        { ingredientId: BASIL, quantity: 5 },
      ],
    });
    expect(await screen.findByText('Version 2 published. New orders use it.')).toBeInTheDocument();
    expect(document.querySelector('dialog')).toBeNull();
    const recipe = screen.getByRole('region', { name: 'Recipe' });
    expect(await within(recipe).findByText('Current: v2')).toBeInTheDocument();
    expect(within(recipe).getByRole('rowheader', { name: 'Basil' })).toBeInTheDocument();
    const history = screen.getByRole('region', { name: 'Version history' });
    await waitFor(() => expect(within(history).getAllByRole('listitem')).toHaveLength(2));
    expect(within(history).getAllByRole('listitem')[0]).toHaveTextContent('v2');
    expect(within(history).getAllByRole('listitem')[0]).toHaveTextContent('Used by new orders');
    expect(screen.getByRole('button', { name: /Tomato Soup/ })).toHaveTextContent('recipe v2');
  });

  it('removes a line, and offers each ingredient only once', async () => {
    const { service, inventory } = services();
    const { user, dialog } = await openEditor(service, inventory);
    await user.click(within(dialog).getByRole('button', { name: '+ Add ingredient' }));
    const second = within(dialog).getByLabelText('Ingredient 2');
    expect(within(second).queryByRole('option', { name: 'Tomato (g)' })).toBeNull();
    await user.selectOptions(second, CREAM);
    expect(within(dialog).getByLabelText('Quantity per portion (ml)')).toBeInTheDocument();
    await user.type(quantity(dialog, 2), '30');

    await user.click(within(dialog).getByRole('button', { name: 'Remove ingredient 1 (Tomato)' }));
    expect(lines(dialog)).toHaveLength(1);
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));
    expect(service.replaceRecipe).toHaveBeenCalledWith(SOUP, { lines: [{ ingredientId: CREAM, quantity: 30 }] });
  });

  it('checks the lines before sending: at least one, an ingredient and a positive quantity on each', async () => {
    const { service, inventory } = services();
    const { user, dialog } = await openEditor(service, inventory);

    await user.clear(quantity(dialog, 1));
    await user.type(quantity(dialog, 1), '0');
    await user.click(within(dialog).getByRole('button', { name: '+ Add ingredient' }));
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));
    expect(quantity(dialog, 1)).toHaveAccessibleDescription('Quantity per portion must be greater than 0.');
    expect(within(dialog).getByLabelText('Ingredient 2')).toHaveAccessibleDescription('Choose an ingredient.');

    await user.click(within(dialog).getByRole('button', { name: 'Remove ingredient 2' }));
    await user.click(within(dialog).getByRole('button', { name: 'Remove ingredient 1 (Tomato)' }));
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('At least one ingredient is required.');
    expect(service.replaceRecipe).not.toHaveBeenCalled();
  });

  it('shows server validation errors on the line they name', async () => {
    const { service, inventory, failNext } = services();
    failNext(
      new ApiProblemError(422, {
        type: 'about:blank',
        title: 'Validation failed',
        status: 422,
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'lines[0].quantity', message: 'quantity must be a positive number' }],
      }),
    );
    const { user, dialog } = await openEditor(service, inventory);
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));
    expect(await within(dialog).findByText('quantity must be a positive number')).toBeInTheDocument();
    expect(quantity(dialog, 1)).toHaveAttribute('aria-invalid', 'true');
    expect(dialog).toHaveAttribute('open');
  });

  it('marks the lines whose ingredient became inactive after 422 INGREDIENT_INACTIVE', async () => {
    let basilActive = true;
    const inventory: InventoryService = {
      listInventory: async (query) => {
        const rows = ingredients.map((ingredient) => stockRow({ ...ingredient, active: ingredient.id === BASIL ? basilActive : true }));
        const items = rows.filter((row) => query.active === undefined || row.ingredientActive === query.active);
        return { items, page: { number: 1, size: query.size, totalItems: items.length, totalPages: 1 } };
      },
      listMovements: () => Promise.reject(new Error('not used')),
      listLowStockAlerts: () => Promise.reject(new Error('not used')),
    };
    const { service, failNext } = services({ inventory });
    const { user, dialog } = await openEditor(service, inventory);
    await user.click(within(dialog).getByRole('button', { name: '+ Add ingredient' }));
    await user.selectOptions(within(dialog).getByLabelText('Ingredient 2'), BASIL);
    await user.type(quantity(dialog, 2), '5');

    // Basil is deactivated by someone else before the save.
    basilActive = false;
    failNext(new ApiProblemError(422, { type: 'about:blank', title: 'Ingredient inactive', status: 422, code: 'INGREDIENT_INACTIVE' }));
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));

    expect(await within(dialog).findByText('This ingredient is inactive. Choose another one.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Ingredient 2')).toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).getByLabelText('Ingredient 1')).not.toHaveAttribute('aria-invalid');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Code: INGREDIENT_INACTIVE');
  });

  it('says the recipe may have been saved after no answer, and reads the recipe and versions again', async () => {
    const { service, inventory, failNext } = services();
    const { user, dialog } = await openEditor(service, inventory);
    const reads = vi.mocked(service.getRecipe).mock.calls.length;
    failNext(new NetworkError());
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('The recipe may have been saved.');
    await waitFor(() => expect(vi.mocked(service.getRecipe).mock.calls.length).toBe(reads + 1));
    expect(dialog).toHaveAttribute('open');
    expect(quantity(dialog, 1)).toHaveValue(300);
  });

  it.each([
    [404, 'RESOURCE_NOT_FOUND', 'This menu item no longer exists.'],
    [403, 'FORBIDDEN', 'Managers only.'],
  ])('shows a %i with its text and code', async (status, code, text) => {
    const { service, inventory, failNext } = services();
    failNext(new ApiProblemError(status, { type: 'about:blank', title: code, status, code, detail: status === 403 ? 'Managers only.' : 'Gone.' }));
    const { user, dialog } = await openEditor(service, inventory);
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('The recipe was not saved.');
    expect(alert).toHaveTextContent(text);
    expect(alert).toHaveTextContent(`Code: ${code}`);
  });

  it('keeps Edit recipe disabled without an ingredient source', async () => {
    const { service } = services();
    render(<RecipesHttpPage service={service} />);
    await within(await screen.findByRole('region', { name: 'Recipe' })).findByRole('rowheader', { name: 'Tomato' });
    expect(screen.getByRole('button', { name: 'Edit recipe' })).toBeDisabled();
  });
});

describe('S3-05 recipe validation and focus', () => {
  it('focuses the first invalid quantity without sending a request', async () => {
    const { service, inventory } = services();
    const { user, dialog } = await openEditor(service, inventory);

    await user.clear(quantity(dialog, 1));
    await user.type(quantity(dialog, 1), '0');
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));

    expect(quantity(dialog, 1)).toHaveFocus();
    expect(quantity(dialog, 1)).toHaveAttribute('aria-invalid', 'true');
    expect(service.replaceRecipe).not.toHaveBeenCalled();
  });

  it('focuses the missing ingredient before its invalid quantity', async () => {
    const { service, inventory } = services();
    const { user, dialog } = await openEditor(service, inventory);

    await user.click(within(dialog).getByRole('button', { name: '+ Add ingredient' }));
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));

    const ingredient = within(dialog).getByLabelText('Ingredient 2');

    expect(ingredient).toHaveFocus();
    expect(ingredient).toHaveAttribute('aria-invalid', 'true');
    expect(service.replaceRecipe).not.toHaveBeenCalled();
  });

  it('focuses Add ingredient when all recipe lines are removed', async () => {
    const { service, inventory } = services();
    const { user, dialog } = await openEditor(service, inventory);

    await user.click(within(dialog).getByRole('button', { name: 'Remove ingredient 1 (Tomato)' }));
    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));

    expect(within(dialog).getByRole('button', { name: '+ Add ingredient' })).toHaveFocus();
    expect(within(dialog).getByRole('alert')).toHaveTextContent('At least one ingredient is required.');
    expect(service.replaceRecipe).not.toHaveBeenCalled();
  });

  it('blocks a recipe containing an ingredient absent from the loaded active list', async () => {
    const inventory = createMockInventoryService({
      items: ingredients.map((ingredient) =>
        stockRow({
          ...ingredient,
          active: ingredient.id !== TOMATO,
        }),
      ),
    });

    const { service } = services({ inventory });
    const { user, dialog } = await openEditor(service, inventory);

    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));

    const ingredient = within(dialog).getByLabelText('Ingredient 1');

    expect(ingredient).toHaveAttribute('aria-invalid', 'true');
    expect(ingredient).toHaveFocus();
    expect(within(dialog).getByText('This ingredient is inactive. Choose another one.')).toBeInTheDocument();
    expect(service.replaceRecipe).not.toHaveBeenCalled();
  });
});


describe('S3-05 ingredient list availability', () => {
  it('allows publishing while the active ingredient list is loading', async () => {
    const inventory: InventoryService = {
      listInventory: vi.fn(
        () => new Promise<Awaited<ReturnType<InventoryService['listInventory']>>>(() => {}),
      ),
      listMovements: () => Promise.reject(new Error('not used')),
      listLowStockAlerts: () => Promise.reject(new Error('not used')),
    };

    const { service } = services({ inventory });
    const user = userEvent.setup();

    render(<RecipesHttpPage service={service} inventory={inventory} />);

    await within(await screen.findByRole('region', { name: 'Recipe' }))
      .findByRole('rowheader', { name: 'Tomato' });

    await user.click(screen.getByRole('button', { name: 'Edit recipe' }));

    const dialog = document.querySelector('dialog')!;

    await waitFor(() => expect(inventory.listInventory).toHaveBeenCalled());

    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));

    expect(service.replaceRecipe).toHaveBeenCalledTimes(1);
    expect(service.replaceRecipe).toHaveBeenCalledWith(SOUP, {
      lines: [{ ingredientId: TOMATO, quantity: 300 }],
    });

    expect(await screen.findByText('Version 2 published. New orders use it.'))
      .toBeInTheDocument();
  });

  it('allows publishing when the active ingredient list fails to load', async () => {
    const inventory: InventoryService = {
      listInventory: vi.fn(async () => {
        throw new NetworkError();
      }),
      listMovements: () => Promise.reject(new Error('not used')),
      listLowStockAlerts: () => Promise.reject(new Error('not used')),
    };

    const { service } = services({ inventory });
    const user = userEvent.setup();

    render(<RecipesHttpPage service={service} inventory={inventory} />);

    await within(await screen.findByRole('region', { name: 'Recipe' }))
      .findByRole('rowheader', { name: 'Tomato' });

    await user.click(screen.getByRole('button', { name: 'Edit recipe' }));

    const dialog = document.querySelector('dialog')!;

    await within(dialog).findByRole('button', { name: /retry/i });

    await user.click(within(dialog).getByRole('button', { name: 'Publish v2' }));

    expect(service.replaceRecipe).toHaveBeenCalledTimes(1);
    expect(service.replaceRecipe).toHaveBeenCalledWith(SOUP, {
      lines: [{ ingredientId: TOMATO, quantity: 300 }],
    });

    expect(await screen.findByText('Version 2 published. New orders use it.'))
      .toBeInTheDocument();
  });
});
