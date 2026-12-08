import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { InventoryService, ListInventoryQuery, ListMovementsQuery } from '../../api/inventoryService';
import { sampleInventory } from '../../api/mock/sampleScreens';
import type { InventoryItem, InventoryItemPage, StockMovement, StockMovementPage } from '../../api/types';
import { InventoryStockPage } from './InventoryStockPage';

// The http-mode Inventory screen with a scripted InventoryService: each request waits until the
// test answers it. No HTTP client or API is involved.

interface Pending<Q, T> {
  query: Q;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function scripted() {
  const inventory: Array<Pending<ListInventoryQuery, InventoryItemPage>> = [];
  const movements: Array<Pending<ListMovementsQuery, StockMovementPage>> = [];
  const service: InventoryService = {
    listInventory: (query) => new Promise((resolve, reject) => inventory.push({ query, resolve, reject })),
    listMovements: (query) => new Promise((resolve, reject) => movements.push({ query, resolve, reject })),
  };
  return { service, inventory, movements };
}

function pageOf<T>(items: T[], number = 1, size = 50, totalItems = items.length) {
  return { items, page: { number, size, totalItems, totalPages: Math.ceil(totalItems / size) } };
}

const rows: InventoryItem[] = sampleInventory().slice(0, 4);
const problem = (status: number, code: string) =>
  new ApiProblemError(status, { type: 'about:blank', title: code, status, code });

async function answer<T>(pending: { resolve: (value: T) => void }, value: T) {
  await act(async () => pending.resolve(value));
}

async function fail(pending: { reject: (error: unknown) => void }, error: unknown) {
  await act(async () => pending.reject(error));
}

function stockTable() {
  return screen.getByRole('region', { name: 'Stock' });
}

describe('InventoryStockPage (http mode)', () => {
  it('shows a loading state, then the stock rows of GET /inventory', async () => {
    const { service, inventory } = scripted();
    render(<InventoryStockPage service={service} />);
    expect(screen.getByText('Loading stock levels…')).toBeInTheDocument();
    expect(inventory[0]!.query).toEqual({ page: 1, size: 50 });

    await answer(inventory[0]!, pageOf(rows));
    expect(within(stockTable()).getByRole('rowheader', { name: 'Eggs' })).toBeInTheDocument();
    expect(within(stockTable()).getAllByRole('row')).toHaveLength(rows.length + 1);
    // Nothing from the sample data beyond the answer.
    expect(screen.queryByText('Olive oil')).toBeNull();
  });

  it('keeps Edit, Adjust and New ingredient disabled', async () => {
    const { service, inventory } = scripted();
    render(<InventoryStockPage service={service} />);
    await answer(inventory[0]!, pageOf(rows));
    expect(screen.getByRole('button', { name: '+ New ingredient' })).toBeDisabled();
    for (const button of within(stockTable()).getAllByRole('button', { name: /^(Edit|Adjust)$/ })) expect(button).toBeDisabled();
  });

  it('shows an empty state, and a filter-specific one when a filter is set', async () => {
    const { service, inventory } = scripted();
    const user = userEvent.setup();
    render(<InventoryStockPage service={service} />);
    await answer(inventory[0]!, pageOf([]));
    expect(screen.getByText('No ingredients yet.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Low stock only' }));
    await answer(inventory[1]!, pageOf([]));
    expect(screen.getByText('No ingredients match this filter.')).toBeInTheDocument();
  });

  it('sends lowStock and active with the filters and starts again at page 1', async () => {
    const { service, inventory } = scripted();
    const user = userEvent.setup();
    render(<InventoryStockPage service={service} />);
    await answer(inventory[0]!, pageOf(rows, 1, 2, 4));

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(inventory[1]!.query).toEqual({ page: 2, size: 50 });
    await answer(inventory[1]!, pageOf(rows.slice(2), 2, 2, 4));

    await user.click(screen.getByRole('button', { name: 'Low stock only' }));
    expect(screen.getByRole('button', { name: 'Low stock only' })).toHaveAttribute('aria-pressed', 'true');
    expect(inventory[2]!.query).toEqual({ page: 1, size: 50, lowStock: true });
    await answer(inventory[2]!, pageOf(rows));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Ingredients' }), 'active');
    expect(inventory[3]!.query).toEqual({ page: 1, size: 50, active: true, lowStock: true });
    await answer(inventory[3]!, pageOf(rows));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ingredients' }), 'inactive');
    expect(inventory[4]!.query).toEqual({ page: 1, size: 50, active: false, lowStock: true });
  });

  it('shows the paging position and disables Previous on the first page', async () => {
    const { service, inventory } = scripted();
    render(<InventoryStockPage service={service} />);
    await answer(inventory[0]!, pageOf(rows, 1, 2, 4));
    expect(screen.getByText('Page 1 of 2 · 4 ingredients')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('shows an error with Retry when the first load fails, and loads on Retry', async () => {
    const { service, inventory } = scripted();
    const user = userEvent.setup();
    render(<InventoryStockPage service={service} />);
    await fail(inventory[0]!, new NetworkError());
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent("Stock levels couldn't be loaded.");
    expect(alert).toHaveTextContent('There was no answer from the server.');
    expect(screen.queryByText('Eggs')).toBeNull();

    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(inventory).toHaveLength(2);
    await answer(inventory[1]!, pageOf(rows));
    expect(within(stockTable()).getByRole('rowheader', { name: 'Eggs' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the Problem text and code of a server error', async () => {
    const { service, inventory } = scripted();
    render(<InventoryStockPage service={service} />);
    await fail(
      inventory[0]!,
      new ApiProblemError(503, { type: 'about:blank', title: 'Unavailable', status: 503, code: 'SERVICE_UNAVAILABLE', detail: 'Try again later.' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Try again later.');
    expect(screen.getByRole('alert')).toHaveTextContent('Code: SERVICE_UNAVAILABLE');
  });

  it.each([
    [401, 'UNAUTHENTICATED', 'Your session has ended.'],
    [403, 'FORBIDDEN', "You don't have access to stock levels."],
  ])('shows %i without Retry', async (status, code, title) => {
    const { service, inventory } = scripted();
    render(<InventoryStockPage service={service} />);
    await fail(inventory[0]!, problem(status, code));
    expect(screen.getByRole('alert')).toHaveTextContent(title);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('keeps the shown rows with a warning when a later load fails', async () => {
    const { service, inventory } = scripted();
    const user = userEvent.setup();
    render(<InventoryStockPage service={service} />);
    await answer(inventory[0]!, pageOf(rows));
    await user.click(screen.getByRole('button', { name: 'Low stock only' }));
    await fail(inventory[1]!, new NetworkError());
    expect(screen.getByRole('alert')).toHaveTextContent('The list shows the last stock levels that were loaded.');
    expect(within(stockTable()).getByRole('rowheader', { name: 'Eggs' })).toBeInTheDocument();
  });

  it('shows the low-stock banner for active low-stock rows of the page', async () => {
    const { service, inventory } = scripted();
    render(<InventoryStockPage service={service} />);
    const low = rows.map((row, i) => ({ ...row, lowStock: i < 2, ingredientActive: i !== 1 }));
    await answer(inventory[0]!, pageOf(low));
    expect(screen.getByRole('status')).toHaveTextContent('1 ingredient on this page at or below their low-stock threshold');
  });
});

describe('InventoryStockPage History (GET /inventory/movements)', () => {
  const user = { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' };
  const movements: StockMovement[] = [
    {
      id: 'm-1',
      ingredientId: rows[0]!.ingredientId,
      type: 'ADJUSTMENT',
      quantity: -5,
      onHandAfter: 115,
      reservedAfter: 2,
      reason: 'PHYSICAL_COUNT_CORRECTION',
      note: 'Broken',
      performedBy: user,
      createdAt: '2026-12-07T09:00:00Z',
    },
    {
      id: 'm-2',
      ingredientId: 'not-on-this-page',
      type: 'RESERVE',
      quantity: 30,
      onHandAfter: 500,
      reservedAfter: 30,
      orderId: 'o-1',
      performedBy: user,
      createdAt: '2026-12-07T08:00:00Z',
    },
  ];

  async function openHistory() {
    const { service, inventory, movements: pending } = scripted();
    const u = userEvent.setup();
    render(<InventoryStockPage service={service} />);
    await answer(inventory[0]!, pageOf(rows));
    await u.click(screen.getByRole('button', { name: 'History' }));
    return { pending, u };
  }

  it('loads the history on demand and shows each movement', async () => {
    const { pending } = await openHistory();
    expect(screen.getByRole('button', { name: 'History' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Loading stock history…')).toBeInTheDocument();
    expect(pending[0]!.query).toEqual({ page: 1, size: 20 });

    await answer(pending[0]!, pageOf(movements, 1, 20));
    const history = screen.getByRole('region', { name: 'Stock history' });
    const [first, second] = within(history).getAllByRole('row').slice(1);
    expect(first).toHaveTextContent('Eggs');
    expect(first).toHaveTextContent('Adjusted');
    expect(first).toHaveTextContent('-5 piece');
    expect(first).toHaveTextContent('Physical count correction: Broken');
    expect(first).toHaveTextContent('Demo Manager');
    expect(second).toHaveTextContent('Other ingredient');
    expect(second).toHaveTextContent('Reserved');
    expect(second).toHaveTextContent('+30');
  });

  it('shows an empty history', async () => {
    const { pending } = await openHistory();
    await answer(pending[0]!, pageOf([], 1, 20));
    expect(screen.getByText('No stock movements yet.')).toBeInTheDocument();
  });

  it('shows 403 for a role that may not read the history, and errors with Retry', async () => {
    const forbidden = await openHistory();
    await fail(forbidden.pending[0]!, problem(403, 'FORBIDDEN'));
    expect(screen.getByRole('alert')).toHaveTextContent("You don't have access to stock history.");
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('offers Retry after a failed history load', async () => {
    const { pending, u } = await openHistory();
    await fail(pending[0]!, new NetworkError());
    await u.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Retry' }));
    expect(pending).toHaveLength(2);
  });
});
