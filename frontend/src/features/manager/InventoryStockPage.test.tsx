import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError, NetworkError } from '../../api/errors';
import type { InventoryService, ListInventoryQuery, ListMovementsQuery } from '../../api/inventoryService';
import type { IngredientsService } from '../../api/ingredientsService';
import { sampleInventory } from '../../api/mock/sampleScreens';
import type {
  Ingredient,
  IngredientUpdate,
  InventoryItem,
  InventoryItemPage,
  StockAdjustmentInput,
  StockMovement,
  StockMovementPage,
  LowStockAlertList,
} from '../../api/types';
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
  const alerts: Array<Pending<undefined, LowStockAlertList>> = [];
  const service: InventoryService = {
    listLowStockAlerts: () => new Promise((resolve, reject) => alerts.push({ query: undefined, resolve, reject })),
    listInventory: (query) => new Promise((resolve, reject) => inventory.push({ query, resolve, reject })),
    listMovements: (query) => new Promise((resolve, reject) => movements.push({ query, resolve, reject })),
  };
  return { service, inventory, movements, alerts };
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
});

describe('InventoryStockPage low-stock banner (GET /inventory/low-stock-alerts)', () => {
  const alertList = (count: number): LowStockAlertList => ({
    items: Array.from({ length: count }, (_, i) => ({ ...rows[0]!, ingredientId: `low-${i}`, ingredientName: `Low ${i + 1}`, lowStock: true })),
    generatedAt: '2026-12-17T10:00:00Z',
  });

  async function open() {
    const setup = scripted();
    const user = userEvent.setup();
    render(<InventoryStockPage service={setup.service} />);
    await answer(setup.inventory[0]!, pageOf(rows, 1, 50, 120));
    return { ...setup, user };
  }

  it('counts every alert, more than one page of them, and names the first ten', async () => {
    const { alerts } = await open();
    await answer(alerts[0]!, alertList(51));
    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent('51 ingredients at or below their low-stock threshold');
    expect(banner).toHaveTextContent('Low 1, Low 2');
    expect(banner).toHaveTextContent('Low 10 and 41 more');
    expect(banner).not.toHaveTextContent('Low 11');
  });

  it('names all of exactly ten alerts without "and more"', async () => {
    const { alerts } = await open();
    await answer(alerts[0]!, alertList(10));
    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent('Low 9, Low 10');
    expect(banner).not.toHaveTextContent('more');
  });

  it('uses the singular for one alert', async () => {
    const { alerts } = await open();
    await answer(alerts[0]!, alertList(1));
    expect(screen.getByRole('status')).toHaveTextContent('1 ingredient at or below their low-stock threshold');
  });

  it('shows no banner when nothing is low, also when rows of the page are marked low', async () => {
    const { alerts } = await open();
    await answer(alerts[0]!, alertList(0));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText('Loading low-stock alerts…')).toBeNull();
  });

  it('does not change or read again with the filters and pages of the table', async () => {
    const { alerts, inventory, user } = await open();
    await answer(alerts[0]!, alertList(2));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await answer(inventory[1]!, pageOf(rows, 2, 50, 120));
    await user.click(screen.getByRole('button', { name: 'Low stock only' }));
    await answer(inventory[2]!, pageOf([], 1, 50));
    expect(alerts).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('2 ingredients at or below their low-stock threshold');
  });

  it('loads without blocking the table', async () => {
    await open();
    expect(screen.getByText('Loading low-stock alerts…')).toBeInTheDocument();
    expect(within(stockTable()).getByRole('rowheader', { name: 'Eggs' })).toBeInTheDocument();
  });

  it('keeps the table after a failed read and reads the alerts again on Retry', async () => {
    const { alerts, inventory, user } = await open();
    await fail(alerts[0]!, new NetworkError());
    expect(screen.getByRole('alert')).toHaveTextContent("Low-stock alerts couldn't be loaded.");
    expect(screen.getByRole('alert')).not.toHaveTextContent('last alerts that were loaded');
    expect(within(stockTable()).getByRole('rowheader', { name: 'Eggs' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await answer(alerts[1]!, alertList(1));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('1 ingredient at or below');
    expect(inventory).toHaveLength(1);
  });

  it('offers no Retry after 403', async () => {
    const { alerts } = await open();
    await fail(alerts[0]!, problem(403, 'FORBIDDEN'));
    expect(screen.getByRole('alert')).toHaveTextContent("You don't have access to low-stock alerts.");
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});

describe('InventoryStockPage History (GET /inventory/movements)', () => {
  const user = { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' };
  const movements: StockMovement[] = [
    {
      id: 'm-1',
      ingredientId: rows[0]!.ingredientId,
      ingredientName: 'Eggs',
      unit: 'piece',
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
      ingredientName: 'Saffron',
      unit: 'g',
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

  it('scrolls to the history once when it is opened', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const { pending } = await openHistory();
    expect(scrollIntoView).not.toHaveBeenCalled();

    await answer(pending[0]!, pageOf(movements, 1, 20));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('scrolls again when the history is closed and opened again', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      const { pending, u } = await openHistory();
      await answer(pending[0]!, pageOf(movements, 1, 20));
      expect(scrollIntoView).toHaveBeenCalledTimes(1);

      await u.click(screen.getByRole('button', { name: 'History' }));
      expect(screen.getByRole('button', { name: 'History' })).toHaveAttribute('aria-pressed', 'false');
      expect(screen.queryByRole('region', { name: 'Stock history' })).toBeNull();

      await u.click(screen.getByRole('button', { name: 'History' }));
      expect(pending).toHaveLength(2);
      await answer(pending[1]!, pageOf(movements, 1, 20));
      expect(scrollIntoView).toHaveBeenCalledTimes(2);
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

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
    // An ingredient that is not on the current page of the stock table: the movement carries its own name and unit.
    expect(second).toHaveTextContent('Saffron');
    expect(second).toHaveTextContent('Reserved');
    expect(second).toHaveTextContent('+30 g');
    expect(second).toHaveTextContent('500 g');
    expect(history).not.toHaveTextContent('Other ingredient');
  });

  it('shows the unit a movement was recorded with, not the unit the ingredient has now', async () => {
    const { pending } = await openHistory();
    // Eggs are counted in "piece" on the table now; this movement was recorded when they were counted in "g".
    const recorded: StockMovement = { ...movements[0]!, id: 'm-old', unit: 'g', quantity: -250, onHandAfter: 1000, reservedAfter: 0 };
    await answer(pending[0]!, pageOf([recorded], 1, 20));
    const [row] = within(screen.getByRole('region', { name: 'Stock history' })).getAllByRole('row').slice(1);
    expect(row).toHaveTextContent('-250 g');
    expect(row).toHaveTextContent('1000 g');
    expect(row).not.toHaveTextContent('piece');
  });

  it('takes the ingredient name from the movement, not from the stock table', async () => {
    const { pending } = await openHistory();
    const renamed: StockMovement = { ...movements[0]!, id: 'm-renamed', ingredientName: 'Free-range eggs' };
    await answer(pending[0]!, pageOf([renamed], 1, 20));
    const [row] = within(screen.getByRole('region', { name: 'Stock history' })).getAllByRole('row').slice(1);
    expect(within(row!).getByRole('rowheader')).toHaveTextContent('Free-range eggs');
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

describe('InventoryStockPage Adjust stock (POST /inventory/adjustments)', () => {
  const manager = { id: '00000000-0000-4000-8000-000000000401', username: 'manager01', fullName: 'Demo Manager' };
  // Tomatoes: on hand 9500 g, reserved 350 g in the sample rows.
  const tomatoes = rows[1]!;

  function withAdjustments() {
    const base = scripted();
    const adjustments: Array<Pending<StockAdjustmentInput, StockMovement>> = [];
    const service: InventoryService = {
      ...base.service,
      adjustStock: (query) => new Promise((resolve, reject) => adjustments.push({ query, resolve, reject })),
    };
    return { ...base, service, adjustments };
  }

  async function openAdjust() {
    const setup = withAdjustments();
    const user = userEvent.setup();
    render(<InventoryStockPage service={setup.service} />);
    await answer(setup.inventory[0]!, pageOf(rows));
    await user.click(screen.getByRole('button', { name: 'Adjust stock: Tomatoes' }));
    const dialog = screen.getByRole('dialog', { name: 'Adjust stock: Tomatoes' });
    return { ...setup, user, dialog };
  }

  function movementFor(input: StockAdjustmentInput, onHandAfter: number): StockMovement {
    return {
      id: 'm-new',
      ingredientId: input.ingredientId,
      ingredientName: tomatoes.ingredientName,
      unit: tomatoes.unit,
      type: 'ADJUSTMENT',
      quantity: input.quantityDelta,
      onHandAfter,
      reservedAfter: tomatoes.reserved,
      reason: input.reason,
      performedBy: manager,
      createdAt: '2026-12-09T09:00:00Z',
    };
  }

  async function fillAndSave(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, quantity: string, reason: string) {
    await user.type(within(dialog).getByLabelText('Change in on-hand quantity (g)'), quantity);
    await user.selectOptions(within(dialog).getByLabelText('Reason (required)'), reason);
    await user.click(within(dialog).getByRole('button', { name: 'Save adjustment' }));
  }

  it('keeps Adjust disabled when the service has no adjustStock (mock mode)', async () => {
    const { service, inventory } = scripted();
    render(<InventoryStockPage service={service} />);
    await answer(inventory[0]!, pageOf(rows));
    expect(screen.queryByRole('button', { name: /^Adjust stock:/ })).toBeNull();
    for (const button of within(stockTable()).getAllByRole('button', { name: 'Adjust' })) expect(button).toBeDisabled();
  });

  it('opens the dialog for the row with its stock and focus in the quantity', async () => {
    const { dialog } = await openAdjust();
    expect(dialog).toHaveTextContent('On hand 9500 g · reserved 350 g');
    expect(within(dialog).getByLabelText('Change in on-hand quantity (g)')).toHaveFocus();
    expect(within(dialog).getByLabelText('Reason (required)')).toHaveValue('');
  });

  it('records the adjustment, announces it and reloads the stock and the history', async () => {
    const { user, dialog, adjustments, inventory, alerts, movements } = await openAdjust();
    await user.click(screen.getByRole('button', { name: 'History' }));
    expect(movements).toHaveLength(1);

    await user.type(within(dialog).getByLabelText('Note (optional)'), 'Weekly order');
    await fillAndSave(user, dialog, '+5000', 'PURCHASE_RECEIVED');
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0]!.query).toEqual({
      ingredientId: tomatoes.ingredientId,
      quantityDelta: 5000,
      reason: 'PURCHASE_RECEIVED',
      note: 'Weekly order',
    });
    expect(within(dialog).getByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();

    await answer(adjustments[0]!, movementFor(adjustments[0]!.query, 14500));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Stock of Tomatoes adjusted by +5000 g. On hand is now 14500 g.')).toBeInTheDocument();
    expect(inventory).toHaveLength(2);
    expect(alerts).toHaveLength(2);
    expect(inventory[1]!.query).toEqual({ page: 1, size: 50 });
    expect(movements).toHaveLength(2);
    expect(movements[1]!.query).toEqual({ page: 1, size: 20 });
    expect(screen.getByRole('button', { name: 'Adjust stock: Tomatoes' })).toHaveFocus();
  });

  it('reloads an open history after an adjustment without scrolling to it again', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      const { user, dialog, adjustments, movements } = await openAdjust();
      await user.click(screen.getByRole('button', { name: 'History' }));
      await answer(movements[0]!, pageOf([], 1, 20));
      expect(scrollIntoView).toHaveBeenCalledTimes(1);

      await fillAndSave(user, dialog, '+5000', 'PURCHASE_RECEIVED');
      const adjusted = movementFor(adjustments[0]!.query, 14500);
      await answer(adjustments[0]!, adjusted);
      expect(movements).toHaveLength(2);
      expect(movements[1]!.query).toEqual({ page: 1, size: 20 });

      await answer(movements[1]!, pageOf([adjusted], 1, 20));
      const history = screen.getByRole('region', { name: 'Stock history' });
      expect(within(history).getAllByRole('row')[1]).toHaveTextContent('+5000 g');
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

  it('keeps the last alerts and says so when reading them again fails', async () => {
    const { user, dialog, adjustments, alerts } = await openAdjust();
    await answer(alerts[0]!, { items: [{ ...tomatoes, lowStock: true }], generatedAt: '2026-12-09T09:00:00Z' });
    await fillAndSave(user, dialog, '-100', 'WASTE');
    await answer(adjustments[0]!, movementFor(adjustments[0]!.query, 9400));
    await fail(alerts[1]!, new NetworkError());

    expect(screen.getByRole('alert')).toHaveTextContent('The banner shows the last alerts that were loaded.');
    expect(screen.getByText('1 ingredient at or below their low-stock threshold')).toBeInTheDocument();
  });

  it('ignores a second submit while the request runs', async () => {
    const { user, dialog, adjustments } = await openAdjust();
    await fillAndSave(user, dialog, '-100', 'WASTE');
    await user.click(within(dialog).getByRole('button', { name: 'Saving…' }));
    expect(adjustments).toHaveLength(1);
  });

  it('shows client validation without sending a request', async () => {
    const { user, dialog, adjustments } = await openAdjust();
    await user.click(within(dialog).getByRole('button', { name: 'Save adjustment' }));
    expect(adjustments).toHaveLength(0);
    const quantity = within(dialog).getByLabelText('Change in on-hand quantity (g)');
    expect(quantity).toHaveAttribute('aria-invalid', 'true');
    expect(quantity).toHaveAccessibleDescription(expect.stringContaining('Enter the change in on-hand quantity.'));
    expect(quantity).toHaveFocus();
    expect(within(dialog).getByLabelText('Reason (required)')).toHaveAccessibleDescription(expect.stringContaining('Select a reason.'));

    await fillAndSave(user, dialog, '-5', 'INITIAL_STOCK');
    expect(adjustments).toHaveLength(0);
    expect(dialog).toHaveTextContent('Opening stock must be a positive quantity.');

    // Another reason clears the message; the request is sent.
    await user.selectOptions(within(dialog).getByLabelText('Reason (required)'), 'PHYSICAL_COUNT_CORRECTION');
    expect(dialog).not.toHaveTextContent('Opening stock must be a positive quantity.');
    await user.click(within(dialog).getByRole('button', { name: 'Save adjustment' }));
    expect(adjustments[0]!.query).toMatchObject({ quantityDelta: -5, reason: 'PHYSICAL_COUNT_CORRECTION' });
  });

  it('shows NEGATIVE_AVAILABLE_STOCK under the quantity, keeps the values and reloads the stock', async () => {
    const { user, dialog, adjustments, inventory, alerts } = await openAdjust();
    await fillAndSave(user, dialog, '-9400', 'WASTE');
    await fail(adjustments[0]!, problem(409, 'NEGATIVE_AVAILABLE_STOCK'));
    const quantity = within(dialog).getByLabelText('Change in on-hand quantity (g)');
    expect(quantity).toHaveValue('-9400');
    expect(quantity).toHaveFocus();
    expect(quantity).toHaveAccessibleDescription(
      expect.stringContaining('on hand cannot drop below the stock reserved for pending orders. Code: NEGATIVE_AVAILABLE_STOCK.'),
    );
    expect(inventory).toHaveLength(2);
    expect(alerts).toHaveLength(2);
    // The reloaded row updates the numbers under the title.
    await answer(inventory[1]!, pageOf(rows.map((row) => (row === tomatoes ? { ...row, reserved: 600, available: 8900 } : row))));
    expect(screen.getByRole('dialog')).toHaveTextContent('On hand 9500 g · reserved 600 g');
  });

  it('shows a second INITIAL_STOCK under the reason', async () => {
    const { user, dialog, adjustments, inventory } = await openAdjust();
    await fillAndSave(user, dialog, '100', 'INITIAL_STOCK');
    await fail(adjustments[0]!, problem(409, 'DUPLICATE_RESOURCE'));
    const reason = within(dialog).getByLabelText('Reason (required)');
    expect(reason).toHaveAccessibleDescription(expect.stringContaining('The opening stock of this ingredient is already recorded.'));
    expect(reason).toHaveFocus();
    expect(inventory).toHaveLength(1);
  });

  it('shows 422 field errors under their fields', async () => {
    const { user, dialog, adjustments } = await openAdjust();
    await fillAndSave(user, dialog, '1', 'OTHER');
    await fail(
      adjustments[0]!,
      new ApiProblemError(422, {
        type: 'about:blank',
        title: 'Validation failed',
        status: 422,
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'note', message: 'note must not contain NUL characters' }],
      }),
    );
    expect(within(dialog).getByLabelText('Note (optional)')).toHaveAccessibleDescription(
      expect.stringContaining('note must not contain NUL characters'),
    );
  });

  it.each([
    [404, 'RESOURCE_NOT_FOUND', 'This ingredient no longer exists.', 2],
    [403, 'FORBIDDEN', 'The adjustment was not recorded.', 1],
  ])('shows %i %s in the dialog', async (status, code, text, loads) => {
    const { user, dialog, adjustments, inventory, alerts } = await openAdjust();
    await fillAndSave(user, dialog, '1', 'OTHER');
    await fail(adjustments[0]!, problem(status, code));
    const alert = within(dialog).getByRole('alert');
    expect(alert).toHaveTextContent(text);
    expect(alert).toHaveTextContent(`Code: ${code}`);
    expect(within(dialog).getByRole('button', { name: 'Save adjustment' })).toHaveFocus();
    expect(inventory).toHaveLength(loads);
    expect(alerts).toHaveLength(loads);
  });

  it.each([
    ['no answer', new NetworkError()],
    ['a 503 answer', problem(503, 'SERVICE_UNAVAILABLE')],
  ])('says the adjustment may have been recorded after %s and reloads the stock and the history', async (_label, error) => {
    const { user, dialog, adjustments, inventory, alerts, movements } = await openAdjust();
    await user.click(screen.getByRole('button', { name: 'History' }));
    await fillAndSave(user, dialog, '+5000', 'PURCHASE_RECEIVED');
    await fail(adjustments[0]!, error);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('The adjustment may have been recorded.');
    expect(within(dialog).getByLabelText('Change in on-hand quantity (g)')).toHaveValue('+5000');
    expect(inventory).toHaveLength(2);
    expect(alerts).toHaveLength(2);
    expect(movements).toHaveLength(2);
  });

  it('closes on Cancel without a request and returns focus to the row', async () => {
    const { user, dialog, adjustments } = await openAdjust();
    await user.type(within(dialog).getByLabelText('Change in on-hand quantity (g)'), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(adjustments).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Adjust stock: Tomatoes' })).toHaveFocus();

    // Opening again starts with empty fields.
    await user.click(screen.getByRole('button', { name: 'Adjust stock: Tomatoes' }));
    expect(within(screen.getByRole('dialog')).getByLabelText('Change in on-hand quantity (g)')).toHaveValue('');
  });


  it('S3-05 rejects a malformed ingredient identifier before sending', async () => {
    const { service, inventory, adjustments } = withAdjustments();
    const user = userEvent.setup();

    render(<InventoryStockPage service={service} />);

    await answer(inventory[0]!, pageOf([
      { ...tomatoes, ingredientId: 'invalid-id' },
    ]));

    await user.click(screen.getByRole('button', { name: 'Adjust stock: Tomatoes' }));

    const dialog = screen.getByRole('dialog', { name: 'Adjust stock: Tomatoes' });

    await fillAndSave(user, dialog, '10', 'OTHER');

    expect(adjustments).toHaveLength(0);
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'The ingredient identifier is invalid.',
    );
    expect(within(dialog).getByRole('button', { name: 'Save adjustment' })).toHaveFocus();
  });

  it('S3-05 rejects a null character in the note before sending', async () => {
    const { user, dialog, adjustments } = await openAdjust();

    const note = within(dialog).getByLabelText('Note (optional)');

    fireEvent.change(note, { target: { value: 'before\0after' } });

    await fillAndSave(user, dialog, '10', 'OTHER');

    expect(adjustments).toHaveLength(0);
    expect(note).toHaveAttribute('aria-invalid', 'true');
    expect(note).toHaveAccessibleDescription(
      expect.stringContaining('Note must not contain null characters.'),
    );
    expect(note).toHaveFocus();

    fireEvent.change(note, { target: { value: 'Corrected note' } });

    await user.click(within(dialog).getByRole('button', { name: 'Save adjustment' }));

    expect(adjustments).toHaveLength(1);
    expect(adjustments[0]!.query).toEqual({
      ingredientId: tomatoes.ingredientId,
      quantityDelta: 10,
      reason: 'OTHER',
      note: 'Corrected note',
    });
  });

  it('S3-05 rejects a note over 500 Unicode code points', async () => {
    const { user, dialog, adjustments } = await openAdjust();

    const note = within(dialog).getByLabelText('Note (optional)');

    fireEvent.change(note, { target: { value: '😀'.repeat(501) } });

    await fillAndSave(user, dialog, '10', 'OTHER');

    expect(adjustments).toHaveLength(0);
    expect(note).toHaveAccessibleDescription(
      expect.stringContaining('Note must be 500 characters or fewer.'),
    );
    expect(note).toHaveFocus();
  });

  it('S3-05 accepts a fractional quantity and exactly 500 Unicode code points', async () => {
    const { user, dialog, adjustments } = await openAdjust();

    const note = '😀'.repeat(500);

    fireEvent.change(
      within(dialog).getByLabelText('Note (optional)'),
      { target: { value: note } },
    );

    await fillAndSave(user, dialog, '0.25', 'INITIAL_STOCK');

    expect(adjustments).toHaveLength(1);
    expect(adjustments[0]!.query).toEqual({
      ingredientId: tomatoes.ingredientId,
      quantityDelta: 0.25,
      reason: 'INITIAL_STOCK',
      note,
    });
  });

  it('S3-05 does not claim that a pending stock refresh has succeeded', async () => {
    const { user, dialog, adjustments, inventory } = await openAdjust();

    await fillAndSave(user, dialog, '10', 'OTHER');
    await fail(adjustments[0]!, new NetworkError());

    expect(inventory).toHaveLength(2);
    expect(adjustments).toHaveLength(1);

    const alert = within(dialog).getByRole('alert');

    expect(alert).toHaveTextContent('A stock refresh has been requested.');
    expect(alert).not.toHaveTextContent('The stock levels were loaded again');
    expect(alert).toHaveTextContent('the change may be applied twice');

    expect(within(dialog).getByLabelText('Change in on-hand quantity (g)')).toHaveValue('10');
  });

  it('does not close on Escape while the request runs', async () => {
    const { user, dialog } = await openAdjust();
    await fillAndSave(user, dialog, '1', 'OTHER');
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('InventoryStockPage Edit ingredient and Deactivate (PUT and DELETE /ingredients/{id})', () => {
  const stamp = '2026-12-10T09:00:00Z';
  const rice: InventoryItem = {
    ingredientId: '00000000-0000-4000-8000-000000000601',
    ingredientName: 'Rice',
    ingredientActive: true,
    unit: 'g',
    onHand: 14000,
    reserved: 0,
    available: 14000,
    lowStockThreshold: 5000,
    lowStock: false,
    updatedAt: stamp,
  };
  const bulgur: InventoryItem = { ...rice, ingredientId: '00000000-0000-4000-8000-000000000602', ingredientName: 'Bulgur', onHand: 0, available: 0, lowStockThreshold: 0 };
  const oldOil: InventoryItem = { ...rice, ingredientId: '00000000-0000-4000-8000-000000000603', ingredientName: 'Old oil', unit: 'ml', ingredientActive: false };
  const editRows = [rice, bulgur, oldOil];

  const asIngredient = (item: InventoryItem, overrides: Partial<Ingredient> = {}): Ingredient => ({
    id: item.ingredientId,
    name: item.ingredientName,
    unit: item.unit,
    lowStockThreshold: item.lowStockThreshold,
    active: item.ingredientActive,
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  });

  function withIngredients() {
    const base = scripted();
    const updates: Array<Pending<{ id: string; input: IngredientUpdate }, Ingredient>> = [];
    const deactivations: Array<Pending<string, Ingredient>> = [];
    const ingredients: IngredientsService = {
      createIngredient: () => Promise.reject(new Error('not used')),
      updateIngredient: (id, input) => new Promise((resolve, reject) => updates.push({ query: { id, input }, resolve, reject })),
      deactivateIngredient: (id) => new Promise((resolve, reject) => deactivations.push({ query: id, resolve, reject })),
    };
    return { ...base, ingredients, updates, deactivations };
  }

  async function openEdit(item: InventoryItem) {
    const setup = withIngredients();
    const user = userEvent.setup();
    render(<InventoryStockPage service={setup.service} ingredients={setup.ingredients} />);
    await answer(setup.inventory[0]!, pageOf(editRows));
    await user.click(screen.getByRole('button', { name: `Edit ingredient: ${item.ingredientName}` }));
    const dialog = screen.getByRole('dialog', { name: `Edit ingredient: ${item.ingredientName}` });
    return { ...setup, user, dialog };
  }

  it('keeps Edit disabled when the ingredients service has no update and deactivate (mock mode), and without a service', async () => {
    const { service, inventory } = scripted();
    const createOnly: IngredientsService = { createIngredient: () => Promise.reject(new Error('not used')) };
    const view = render(<InventoryStockPage service={service} ingredients={createOnly} />);
    await answer(inventory[0]!, pageOf(editRows));
    for (const button of within(stockTable()).getAllByRole('button', { name: 'Edit' })) expect(button).toBeDisabled();
    view.unmount();

    const again = scripted();
    render(<InventoryStockPage service={again.service} />);
    await answer(again.inventory[0]!, pageOf(editRows));
    expect(screen.queryByRole('button', { name: /^Edit ingredient:/ })).toBeNull();
  });

  it('shows "Inactive" in Status for an inactive ingredient', async () => {
    const { service, inventory } = scripted();
    render(<InventoryStockPage service={service} />);
    await answer(inventory[0]!, pageOf(editRows));
    const row = within(stockTable()).getByRole('rowheader', { name: 'Old oil' }).closest('tr')!;
    expect(row).toHaveTextContent('Inactive');
    expect(within(stockTable()).getByRole('rowheader', { name: 'Rice' }).closest('tr')).not.toHaveTextContent('Inactive');
  });

  it('opens the form with the row, locks the unit while there is stock, and saves the full PUT body', async () => {
    const { user, dialog, updates, inventory, alerts } = await openEdit(rice);
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Rice');
    expect(within(dialog).getByLabelText('Name')).toHaveFocus();
    expect(within(dialog).getByLabelText('Unit')).toBeDisabled();
    expect(within(dialog).getByLabelText('Unit')).toHaveAccessibleDescription('Locked while the ingredient has stock or reservations.');
    expect(within(dialog).getByText('Active')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), ' Basmati ');
    await user.clear(within(dialog).getByLabelText('Low-stock threshold (g)'));
    await user.type(within(dialog).getByLabelText('Low-stock threshold (g)'), '3000');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(updates[0]!.query).toEqual({ id: rice.ingredientId, input: { name: ' Basmati ', unit: 'g', lowStockThreshold: 3000, active: true } });
    expect(within(dialog).getByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-disabled', 'true');
    await answer(updates[0]!, asIngredient(rice, { name: 'Basmati', lowStockThreshold: 3000 }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Changes to Basmati saved.')).toBeInTheDocument();
    expect(inventory).toHaveLength(2);
    expect(alerts).toHaveLength(2);
    expect(inventory[1]!.query).toEqual(inventory[0]!.query);
    expect(screen.getByRole('button', { name: 'Edit ingredient: Rice' })).toHaveFocus();
  });

  it('lets the unit change when the row has no stock', async () => {
    const { user, dialog, updates } = await openEdit(bulgur);
    expect(within(dialog).getByLabelText('Unit')).toBeEnabled();
    await user.selectOptions(within(dialog).getByLabelText('Unit'), 'piece');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(updates[0]!.query.input).toEqual({ name: 'Bulgur', unit: 'piece', lowStockThreshold: 0, active: true });
  });

  it('checks the fields before sending', async () => {
    const { user, dialog, updates } = await openEdit(rice);
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), '   ');
    await user.clear(within(dialog).getByLabelText('Low-stock threshold (g)'));
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(updates).toHaveLength(0);
    expect(within(dialog).getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).getByLabelText('Name')).toHaveFocus();
    expect(within(dialog).getByLabelText('Low-stock threshold (g)')).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows 409 DUPLICATE_RESOURCE under Name and keeps the values', async () => {
    const { user, dialog, updates, inventory } = await openEdit(rice);
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await fail(updates[0]!, problem(409, 'DUPLICATE_RESOURCE'));
    expect(within(dialog).getByLabelText('Name')).toHaveAccessibleDescription('An ingredient with this name already exists.');
    expect(within(dialog).getByLabelText('Name')).toHaveFocus();
    expect(inventory).toHaveLength(1);
  });

  it('shows 409 RESOURCE_IN_USE under Unit and reloads the stock levels', async () => {
    const { user, dialog, updates, inventory, alerts } = await openEdit(bulgur);
    await user.selectOptions(within(dialog).getByLabelText('Unit'), 'ml');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await fail(updates[0]!, problem(409, 'RESOURCE_IN_USE'));
    expect(within(dialog).getByLabelText('Unit')).toHaveAccessibleDescription("The unit can't be changed while the ingredient has stock or reservations.");
    expect(within(dialog).getByLabelText('Unit')).toHaveValue('ml');
    expect(inventory).toHaveLength(2);
    expect(alerts).toHaveLength(2);
    // The reloaded row shows stock now, so the unit is locked.
    await answer(inventory[1]!, pageOf([rice, { ...bulgur, onHand: 100, available: 100 }, oldOil]));
    expect(within(screen.getByRole('dialog')).getByLabelText('Unit')).toBeDisabled();
  });

  it('shows 422 field errors under their fields', async () => {
    const { user, dialog, updates } = await openEdit(rice);
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await fail(
      updates[0]!,
      new ApiProblemError(422, { type: 'about:blank', title: 'Validation failed', status: 422, code: 'VALIDATION_FAILED', errors: [{ field: 'lowStockThreshold', message: 'lowStockThreshold must not be less than 0' }] }),
    );
    expect(within(dialog).getByLabelText('Low-stock threshold (g)')).toHaveAccessibleDescription(
      expect.stringContaining('lowStockThreshold must not be less than 0'),
    );
  });

  it.each([
    [404, 'RESOURCE_NOT_FOUND', 'This ingredient no longer exists.', 2],
    [403, 'FORBIDDEN', 'The changes were not saved.', 1],
  ])('shows %i %s in the form', async (status, code, text, loads) => {
    const { user, dialog, updates, inventory } = await openEdit(rice);
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await fail(updates[0]!, problem(status, code));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(text);
    expect(within(dialog).getByRole('alert')).toHaveTextContent(`Code: ${code}`);
    expect(within(dialog).getByRole('button', { name: 'Save changes' })).toHaveFocus();
    expect(inventory).toHaveLength(loads);
  });

  it.each([
    ['no answer', new NetworkError()],
    ['a 503 answer', problem(503, 'SERVICE_UNAVAILABLE')],
  ])('says the change may have been saved after %s, keeps the values and reloads', async (_label, error) => {
    const { user, dialog, updates, inventory } = await openEdit(rice);
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'Basmati');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await fail(updates[0]!, error);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('The changes may have been saved.');
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Basmati');
    expect(inventory).toHaveLength(2);
  });

  it('deactivates with DELETE after the confirmation, announces it and reloads', async () => {
    const { user, dialog, deactivations, updates, inventory, alerts } = await openEdit(rice);
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate ingredient' }));
    const confirm = screen.getByRole('dialog', { name: 'Deactivate Rice?' });
    expect(confirm).toHaveAccessibleDescription(expect.stringContaining('stays in history, stock records and existing pending orders'));
    expect(within(confirm).getByRole('button', { name: 'Deactivate' })).toHaveFocus();

    await user.click(within(confirm).getByRole('button', { name: 'Deactivate' }));
    expect(deactivations[0]!.query).toBe(rice.ingredientId);
    expect(updates).toHaveLength(0);
    await answer(deactivations[0]!, asIngredient(rice, { active: false }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Rice deactivated.')).toBeInTheDocument();
    expect(inventory).toHaveLength(2);
    expect(alerts).toHaveLength(2);
  });

  it('treats the 200 for an ingredient that was already inactive as success', async () => {
    const { user, dialog, deactivations } = await openEdit(rice);
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate ingredient' }));
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    // Someone else deactivated it first: the server changes nothing and answers 200 with the current state.
    await answer(deactivations[0]!, asIngredient(rice, { active: false, updatedAt: '2026-12-09T09:00:00Z' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Rice deactivated.')).toBeInTheDocument();
  });

  it('goes back to the form on Cancel in the confirmation, without a request', async () => {
    const { user, dialog, deactivations } = await openEdit(rice);
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate ingredient' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('dialog', { name: 'Edit ingredient: Rice' })).toBeInTheDocument();
    expect(deactivations).toHaveLength(0);
  });

  it('says it may have been deactivated after no answer, back in the form, and reloads', async () => {
    const { user, dialog, deactivations, inventory, alerts } = await openEdit(rice);
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate ingredient' }));
    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    await fail(deactivations[0]!, new NetworkError());
    const form = screen.getByRole('dialog', { name: 'Edit ingredient: Rice' });
    expect(within(form).getByRole('alert')).toHaveTextContent('The ingredient may have been deactivated.');
    expect(inventory).toHaveLength(2);
    expect(alerts).toHaveLength(2);
  });

  it('reactivates an inactive ingredient with PUT active: true and its saved values', async () => {
    const { user, dialog, updates, deactivations } = await openEdit(oldOil);
    expect(within(dialog).getByText('Inactive')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Deactivate ingredient' })).toBeNull();
    await user.clear(within(dialog).getByLabelText('Name'));
    await user.type(within(dialog).getByLabelText('Name'), 'Unsaved edit');
    await user.click(within(dialog).getByRole('button', { name: 'Reactivate ingredient' }));
    expect(updates[0]!.query).toEqual({ id: oldOil.ingredientId, input: { name: 'Old oil', unit: 'ml', lowStockThreshold: 5000, active: true } });
    expect(deactivations).toHaveLength(0);
    await answer(updates[0]!, asIngredient(oldOil, { active: true }));
    expect(screen.getByText('Old oil reactivated.')).toBeInTheDocument();
  });

  it('keeps an inactive ingredient inactive when its changes are saved (PUT active: false)', async () => {
    const { user, dialog, updates } = await openEdit(oldOil);
    await user.clear(within(dialog).getByLabelText('Low-stock threshold (ml)'));
    await user.type(within(dialog).getByLabelText('Low-stock threshold (ml)'), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(updates[0]!.query.input).toEqual({ name: 'Old oil', unit: 'ml', lowStockThreshold: 10, active: false });
  });
});
