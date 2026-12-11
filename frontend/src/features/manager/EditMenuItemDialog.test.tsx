import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { MenuService } from '../../api/menuService';
import { createMockRecipesService } from '../../api/mock/mockRecipesService';
import type { MenuItem, MenuItemUpdate, Problem, Recipe } from '../../api/types';
import { IN_OPEN_ORDER } from './menuItemForm';
import { RecipesHttpPage } from './RecipesHttpPage';

// Edit details, Archive item and Restore item on the http-mode Recipes screen, with the in-memory
// recipe mock and a scripted menu service. They show what the screen sends and how it reacts; they
// are not API integration tests.

const SOUP = '00000000-0000-4000-8000-000000000301';
const SALAD = '00000000-0000-4000-8000-000000000302';
const TOMATO = '00000000-0000-4000-8000-000000000001';

function recipe(menuItemId: string, menuItemName: string): Recipe {
  return {
    menuItemId,
    menuItemName,
    version: 1,
    current: true,
    lines: [{ ingredientId: TOMATO, ingredientName: 'Tomato', unit: 'g', quantity: 300 }],
    updatedAt: '2026-12-10T09:00:00Z',
  };
}

const soup: MenuItem = {
  id: SOUP,
  name: 'Tomato Soup',
  description: 'Warm and smooth.',
  price: 120,
  active: true,
  availablePortions: 3,
  createdAt: '2026-12-10T09:00:00Z',
  updatedAt: '2026-12-10T09:00:00Z',
};
const salad: MenuItem = { ...soup, id: SALAD, name: 'Shepherd Salad', description: 'Fresh.', price: 85.5, active: false, availablePortions: 0 };

function problem(status: number, code: string, extra: Partial<Problem> = {}) {
  return new ApiProblemError(status, { type: 'about:blank', title: code, status, code, ...extra });
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function setup(options: { writes?: boolean } = {}) {
  const items = new Map([soup, salad].map((item) => [item.id, { ...item }]));
  const recipes = createMockRecipesService({ versions: [recipe(SOUP, 'Tomato Soup'), recipe(SALAD, 'Shepherd Salad')] });
  const next: Array<() => Promise<unknown>> = [];
  const listMenuItems = vi.fn(async () => {
    const all = [...items.values()];
    return { items: all, page: { number: 1, size: 100, totalItems: all.length, totalPages: 1 } };
  });
  const updateMenuItem = vi.fn(async (id: string, input: MenuItemUpdate) => {
    const scripted = next.shift();
    if (scripted) return (await scripted()) as MenuItem;
    const updated = { ...items.get(id)!, ...input, availablePortions: input.active ? 3 : 0 };
    items.set(id, updated);
    return updated;
  });
  const archiveMenuItem = vi.fn(async (id: string) => {
    // A scripted answer that resolves still archives the item, like the server would.
    const scripted = next.shift();
    if (scripted) await scripted();
    items.set(id, { ...items.get(id)!, active: false, availablePortions: 0 });
  });
  const menu: MenuService = options.writes === false ? { listMenuItems } : { listMenuItems, updateMenuItem, archiveMenuItem };
  const user = userEvent.setup();
  render(<RecipesHttpPage service={recipes} menu={menu} />);
  return { user, listMenuItems, updateMenuItem, archiveMenuItem, next };
}

const detailsButton = () => screen.getByRole('button', { name: 'Edit details' });

async function openDetails(user: ReturnType<typeof userEvent.setup>, itemName = 'Tomato Soup') {
  if (itemName !== 'Tomato Soup') await user.click(await screen.findByRole('button', { name: new RegExp(`^${itemName}`) }));
  await screen.findByRole('heading', { level: 2, name: new RegExp(`^${itemName}`) });
  await waitFor(() => expect(detailsButton()).toBeEnabled());
  await user.click(detailsButton());
  return document.querySelector('dialog')!;
}

describe('Recipes: menu item status', () => {
  it('reads all menu items without the active filter and marks archived ones in the list and the header', async () => {
    const { user, listMenuItems } = setup();
    const list = await screen.findByRole('region', { name: 'Menu items' });
    const archivedRow = await within(list).findByRole('button', { name: /^Shepherd Salad/ });
    await waitFor(() => expect(within(archivedRow).getByText('Archived')).toBeInTheDocument());
    expect(within(within(list).getByRole('button', { name: /^Tomato Soup/ })).queryByText('Archived')).not.toBeInTheDocument();
    expect(listMenuItems).toHaveBeenCalledWith({ page: 1, size: 100 }, expect.anything());

    expect(await screen.findByText('120.00 TRY')).toBeInTheDocument();
    expect(screen.getByText(/Warm and smooth\./)).toBeInTheDocument();
    await user.click(archivedRow);
    const header = await screen.findByRole('heading', { level: 2, name: /^Shepherd Salad/ });
    expect(within(header).getByText('Archived')).toBeInTheDocument();
    expect(screen.getByText('85.50 TRY')).toBeInTheDocument();
  });

  it('says when the menu items could not be read and keeps Edit details disabled', async () => {
    const recipes = createMockRecipesService({ versions: [recipe(SOUP, 'Tomato Soup')] });
    const listMenuItems = vi.fn(() => Promise.reject(problem(503, 'SERVICE_UNAVAILABLE')));
    render(<RecipesHttpPage service={recipes} menu={{ listMenuItems, updateMenuItem: vi.fn(), archiveMenuItem: vi.fn() }} />);

    expect(await screen.findByText(/Prices and archive status are not shown/)).toBeInTheDocument();
    await screen.findByRole('heading', { level: 2, name: /^Tomato Soup/ });
    expect(detailsButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Edit recipe' })).toBeInTheDocument();
  });

  it('keeps Edit details disabled when the menu service has no writes (mock mode)', async () => {
    setup({ writes: false });
    await screen.findByText('120.00 TRY');
    expect(detailsButton()).toBeDisabled();
    expect(detailsButton()).toHaveAttribute('title', 'Not connected in this build');
  });
});

describe('Edit details', () => {
  it('opens with the saved values and the status, and Cancel returns focus', async () => {
    const { user } = setup();
    const dialog = await openDetails(user);
    expect(within(dialog).getByRole('heading', { name: 'Edit menu item: Tomato Soup' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Tomato Soup');
    expect(within(dialog).getByLabelText('Name')).toHaveFocus();
    expect(within(dialog).getByLabelText('Price (TRY)')).toHaveValue('120.00');
    expect(within(dialog).getByLabelText('Description (optional)')).toHaveValue('Warm and smooth.');
    expect(within(dialog).getByText('Active')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Archive item' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Restore item' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(document.querySelector('dialog')).toBeNull();
    expect(detailsButton()).toHaveFocus();
  });

  it('checks the fields before sending', async () => {
    const { user, updateMenuItem } = setup();
    const dialog = await openDetails(user);
    await user.clear(within(dialog).getByLabelText('Name'));
    const price = within(dialog).getByLabelText('Price (TRY)');
    await user.clear(price);
    await user.type(price, '12.345');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(within(dialog).getByText('Name is required.')).toBeInTheDocument();
    expect(within(dialog).getByText('Use at most two decimals, for example 90.50.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Name')).toHaveFocus();
    expect(updateMenuItem).not.toHaveBeenCalled();
  });

  it('saves with PUT, keeps the item active, disables the buttons meanwhile and reloads the list', async () => {
    const { user, updateMenuItem, listMenuItems, next } = setup();
    const answer = deferred<MenuItem>();
    next.push(() => answer.promise);
    const dialog = await openDetails(user);
    const name = within(dialog).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, ' Tomato Soup XL ');
    const price = within(dialog).getByLabelText('Price (TRY)');
    await user.clear(price);
    await user.type(price, '135.5');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(within(dialog).getByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Archive item' })).toBeDisabled();
    expect(name).toHaveAttribute('readonly');
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    await user.click(within(dialog).getByRole('button', { name: 'Saving…' }));
    expect(updateMenuItem).toHaveBeenCalledTimes(1);
    expect(updateMenuItem).toHaveBeenCalledWith(SOUP, { name: 'Tomato Soup XL', description: 'Warm and smooth.', price: 135.5, active: true });

    const calls = listMenuItems.mock.calls.length;
    answer.resolve({ ...soup, name: 'Tomato Soup XL', price: 135.5 });
    expect(await screen.findByText('Changes to Tomato Soup saved.')).toBeInTheDocument();
    expect(document.querySelector('dialog')).toBeNull();
    await waitFor(() => expect(listMenuItems.mock.calls.length).toBeGreaterThan(calls));
    expect(detailsButton()).toHaveFocus();
  });

  it('keeps an archived item archived when its details are saved', async () => {
    const { user, updateMenuItem } = setup();
    const dialog = await openDetails(user, 'Shepherd Salad');
    expect(within(dialog).getByText('Archived')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Archive item' })).not.toBeInTheDocument();
    const description = within(dialog).getByLabelText('Description (optional)');
    await user.clear(description);
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(updateMenuItem).toHaveBeenCalledTimes(1));
    expect(updateMenuItem).toHaveBeenCalledWith(SALAD, { name: 'Shepherd Salad', description: '', price: 85.5, active: false });
  });

  it('puts 422 field errors under the fields', async () => {
    const { user, next } = setup();
    next.push(() => Promise.reject(problem(422, 'VALIDATION_FAILED', { errors: [{ field: 'price', message: 'price is too large to be stored' }] })));
    const dialog = await openDetails(user);
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await within(dialog).findByText('price is too large to be stored')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Price (TRY)')).toHaveFocus();
    expect(within(dialog).getByLabelText('Price (TRY)')).toHaveAttribute('aria-invalid', 'true');
  });

  it('keeps the dialog after no answer, says the change may have been saved and reloads the list', async () => {
    const { user, next, listMenuItems } = setup();
    next.push(() => Promise.reject(new NetworkError('Network request failed')));
    const dialog = await openDetails(user);
    const calls = listMenuItems.mock.calls.length;
    await user.type(within(dialog).getByLabelText('Name'), ' Deluxe');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await within(dialog).findByText('The changes may have been saved.')).toBeInTheDocument();
    await waitFor(() => expect(listMenuItems.mock.calls.length).toBeGreaterThan(calls));
    expect(document.querySelector('dialog')).toBe(dialog);
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Tomato Soup Deluxe');
    expect(within(dialog).getByRole('button', { name: 'Save changes' })).toHaveFocus();
  });

  it('says a 404 item no longer exists and reloads the list', async () => {
    const { user, next, listMenuItems } = setup();
    next.push(() => Promise.reject(problem(404, 'RESOURCE_NOT_FOUND', { detail: 'Menu item not found.' })));
    const dialog = await openDetails(user);
    const calls = listMenuItems.mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await within(dialog).findByText(/This menu item no longer exists\. Menu item not found\./)).toBeInTheDocument();
    await waitFor(() => expect(listMenuItems.mock.calls.length).toBeGreaterThan(calls));
  });

  it('shows the server text and code of a 403', async () => {
    const { user, next } = setup();
    next.push(() => Promise.reject(problem(403, 'FORBIDDEN', { detail: 'Only managers can change menu items.' })));
    const dialog = await openDetails(user);
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Only managers can change menu items.');
    expect(alert).toHaveTextContent('FORBIDDEN');
  });
});

describe('Archive item', () => {
  it('asks for confirmation in the same dialog and archives with DELETE', async () => {
    const { user, archiveMenuItem, updateMenuItem, next } = setup();
    const answer = deferred<void>();
    next.push(() => answer.promise);
    const dialog = await openDetails(user);
    await user.click(within(dialog).getByRole('button', { name: 'Archive item' }));

    expect(within(dialog).getByRole('heading', { name: 'Archive Tomato Soup?' })).toBeInTheDocument();
    const confirm = within(dialog).getByRole('button', { name: 'Archive' });
    expect(confirm).toHaveFocus();
    await user.click(confirm);
    expect(within(dialog).getByRole('button', { name: 'Archiving…' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Archiving…' }));
    expect(archiveMenuItem).toHaveBeenCalledTimes(1);
    expect(archiveMenuItem).toHaveBeenCalledWith(SOUP);
    expect(updateMenuItem).not.toHaveBeenCalled();

    answer.resolve();
    expect(await screen.findByText('Tomato Soup archived. Waiters can no longer add it to new orders.')).toBeInTheDocument();
    const list = screen.getByRole('region', { name: 'Menu items' });
    await waitFor(() => expect(within(within(list).getByRole('button', { name: /^Tomato Soup/ })).getByText('Archived')).toBeInTheDocument());
  });

  it('shows 409 RESOURCE_IN_USE with a clear message and the code', async () => {
    const { user, next } = setup();
    next.push(() => Promise.reject(problem(409, 'RESOURCE_IN_USE', { detail: 'Menu item is in an open order.' })));
    const dialog = await openDetails(user);
    await user.click(within(dialog).getByRole('button', { name: 'Archive item' }));
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('The menu item was not archived.');
    expect(alert).toHaveTextContent(IN_OPEN_ORDER);
    expect(alert).toHaveTextContent('RESOURCE_IN_USE');
    expect(within(dialog).getByRole('button', { name: 'Archive item' })).toHaveFocus();
  });

  it('goes back to the form on Cancel without sending anything', async () => {
    const { user, archiveMenuItem } = setup();
    const dialog = await openDetails(user);
    await user.click(within(dialog).getByRole('button', { name: 'Archive item' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(within(dialog).getByRole('button', { name: 'Archive item' })).toHaveFocus();
    expect(archiveMenuItem).not.toHaveBeenCalled();
  });
});

describe('Restore item', () => {
  it('sends the full saved body with active true, not the unsaved edits', async () => {
    const { user, updateMenuItem } = setup();
    const dialog = await openDetails(user, 'Shepherd Salad');
    await user.type(within(dialog).getByLabelText('Name'), ' (draft)');
    await user.click(within(dialog).getByRole('button', { name: 'Restore item' }));

    expect(await screen.findByText('Shepherd Salad restored. Waiters can add it to new orders again.')).toBeInTheDocument();
    expect(updateMenuItem).toHaveBeenCalledTimes(1);
    expect(updateMenuItem).toHaveBeenCalledWith(SALAD, { name: 'Shepherd Salad', description: 'Fresh.', price: 85.5, active: true });
    const header = screen.getByRole('heading', { level: 2, name: /^Shepherd Salad/ });
    await waitFor(() => expect(within(header).queryByText('Archived')).not.toBeInTheDocument());
  });

  it('reports an unclear restore and reloads the list', async () => {
    const { user, next, listMenuItems } = setup();
    next.push(() => Promise.reject(problem(503, 'SERVICE_UNAVAILABLE')));
    const dialog = await openDetails(user, 'Shepherd Salad');
    const calls = listMenuItems.mock.calls.length;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Restore item' }));

    expect(await within(dialog).findByText('The menu item may have been restored.')).toBeInTheDocument();
    await waitFor(() => expect(listMenuItems.mock.calls.length).toBeGreaterThan(calls));
  });
});
