import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { IngredientsService } from '../../api/ingredientsService';
import type { InventoryService, ListInventoryQuery } from '../../api/inventoryService';
import type { Ingredient, IngredientUpdate, InventoryItem, StockAdjustmentInput, StockMovement } from '../../api/types';
import { StateMessage } from '../../components/StateMessage';
import { AdjustStockDialog } from './AdjustStockDialog';
import { EditIngredientDialog, type IngredientChange } from './EditIngredientDialog';
import { describeLoadError } from './loadErrors';
import { NewIngredientDialog } from './NewIngredientDialog';
import { StockHistory } from './StockHistory';
import { StockTable } from './StockTable';
import { useLoadedPage } from './useLoadedPage';

/** Rows per page of `GET /inventory` (the contract allows 1–100). */
export const INVENTORY_PAGE_SIZE = 50;

type ActiveFilter = 'all' | 'active' | 'inactive';

const plainNumber = new Intl.NumberFormat('en-US', { useGrouping: false });
const signedNumber = new Intl.NumberFormat('en-US', { useGrouping: false, signDisplay: 'exceptZero' });

const ACTIVE_PARAM: Record<ActiveFilter, boolean | undefined> = { all: undefined, active: true, inactive: false };

/** Names listed in the low-stock banner before "and N more"; the count always covers all alerts. */
const ALERT_NAMES_SHOWN = 10;

interface InventoryStockPageProps {
  service: InventoryService;
  /**
   * `POST /ingredients` for New ingredient, and `PUT`/`DELETE /ingredients/{ingredientId}` for Edit
   * and Deactivate when the service has them. Left out, those buttons stay disabled.
   */
  ingredients?: IngredientsService | null;
}

/**
 * scr-04a in http mode: the stock levels of `GET /inventory`, with the `active` and `lowStock`
 * filters and paging, and History from `GET /inventory/movements`. The low-stock banner is read
 * separately from `GET /inventory/low-stock-alerts`, so it covers every page whatever the filters,
 * and is read again after anything that may have changed stock. New ingredient opens the same
 * form as in mock mode and, after a create, loads the stock levels again so the new ingredient
 * shows with 0 stock. Adjust opens Adjust stock for the row when the service has `adjustStock`
 * (`POST /inventory/adjustments`); after a recorded or possibly recorded adjustment the stock levels
 * and the history are loaded again. Edit opens Edit ingredient (scr-04g, with Deactivate and
 * Reactivate) when the ingredients service has `updateIngredient` and `deactivateIngredient`; after a
 * saved or possibly saved change the current page is read again with the same filters, so an
 * ingredient that no longer matches the active filter leaves the page. The order of the rows is the
 * server's; the contract doesn't define one.
 */
export function InventoryStockPage({ service, ingredients = null }: InventoryStockPageProps) {
  const [page, setPage] = useState(1);
  const [lowOnly, setLowOnly] = useState(false);
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all');
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Set by the History button, so a reload of an open history does not move the page. */
  const revealHistory = useRef(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const [adjusting, setAdjusting] = useState<InventoryItem | null>(null);
  const adjustButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasAdjusting = useRef(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const editButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasEditing = useRef(false);
  // Remounting the history reads GET /inventory/movements again from its first page.
  const [historyKey, setHistoryKey] = useState(0);
  const filterId = useId();

  // Focus goes back to "+ New ingredient" whenever the dialog closes.
  useEffect(() => {
    if (wasOpen.current && !dialogOpen) newButtonRef.current?.focus();
    wasOpen.current = dialogOpen;
  }, [dialogOpen]);

  // Focus goes back to the row's Adjust button when Adjust stock closes, or to New ingredient if
  // the row is gone after the reload.
  useEffect(() => {
    if (wasAdjusting.current && adjusting === null) {
      const button = adjustButtonRef.current;
      if (button?.isConnected) button.focus();
      else newButtonRef.current?.focus();
    }
    wasAdjusting.current = adjusting !== null;
  }, [adjusting]);

  // The same for Edit ingredient and the row's Edit button.
  useEffect(() => {
    if (wasEditing.current && editing === null) {
      const button = editButtonRef.current;
      if (button?.isConnected) button.focus();
      else newButtonRef.current?.focus();
    }
    wasEditing.current = editing !== null;
  }, [editing]);

  const load = useCallback(
    (signal: AbortSignal) => {
      const query: ListInventoryQuery = { page, size: INVENTORY_PAGE_SIZE };
      const active = ACTIVE_PARAM[activeFilter];
      if (active !== undefined) query.active = active;
      if (lowOnly) query.lowStock = true;
      return service.listInventory(query, { signal });
    },
    [service, page, lowOnly, activeFilter],
  );
  const stock = useLoadedPage(load);
  const items = stock.data?.items ?? [];
  const meta = stock.data?.page;
  const error = stock.error === null ? null : describeLoadError(stock.error, 'stock levels');

  const loadAlerts = useCallback((signal: AbortSignal) => service.listLowStockAlerts({ signal }), [service]);
  const lowStock = useLoadedPage(loadAlerts);
  const alerts = lowStock.data?.items ?? [];
  const alertsError = lowStock.error === null ? null : describeLoadError(lowStock.error, 'low-stock alerts');

  /** Reads the rows and the alerts again, after something that may have changed them. */
  function reloadLevels() {
    stock.retry();
    lowStock.retry();
  }

  const adjustStock = service.adjustStock;
  const adjust = adjustStock ? (input: StockAdjustmentInput) => adjustStock.call(service, input) : null;
  // The row as last loaded, so the numbers under the dialog title follow a reload.
  const adjustItem = adjusting ? (items.find((item) => item.ingredientId === adjusting.ingredientId) ?? adjusting) : null;

  const updateIngredient = ingredients?.updateIngredient;
  const deactivateIngredient = ingredients?.deactivateIngredient;
  const editActions =
    ingredients && updateIngredient && deactivateIngredient
      ? {
          update: (ingredientId: string, input: IngredientUpdate) => updateIngredient.call(ingredients, ingredientId, input),
          deactivate: (ingredientId: string) => deactivateIngredient.call(ingredients, ingredientId),
        }
      : null;
  const editItem = editing ? (items.find((item) => item.ingredientId === editing.ingredientId) ?? editing) : null;

  function handleIngredientChanged(ingredient: Ingredient, change: IngredientChange) {
    const text = { saved: 'saved', deactivated: 'deactivated', reactivated: 'reactivated' }[change];
    setFeedback(change === 'saved' ? `Changes to ${ingredient.name} saved.` : `${ingredient.name} ${text}.`);
    setEditing(null);
    reloadLevels();
  }

  function reloadStock() {
    reloadLevels();
    setHistoryKey((key) => key + 1);
  }

  function handleAdjusted(movement: StockMovement) {
    const item = adjustItem;
    if (item) {
      setFeedback(
        `Stock of ${item.ingredientName} adjusted by ${signedNumber.format(movement.quantity)} ${item.unit}. ` +
          `On hand is now ${plainNumber.format(movement.onHandAfter)} ${item.unit}.`,
      );
    }
    setAdjusting(null);
    reloadStock();
  }

  function handleCreated(ingredient: Ingredient) {
    setFeedback(`${ingredient.name} created. It starts with 0 stock.`);
    setDialogOpen(false);
    // The new ingredient has a stock row now; read the current page again to show it. With 0 stock it
    // may be an alert at once.
    reloadLevels();
  }

  let body;
  if (stock.data === null && error !== null) {
    body = (
      <StateMessage
        tone="error"
        title={error.title}
        detail={error.detail}
        code={error.code}
        action={
          error.retry ? (
            <button type="button" className="btn btn--primary" onClick={stock.retry}>
              Retry
            </button>
          ) : undefined
        }
      />
    );
  } else if (stock.data === null) {
    body = <StateMessage tone="neutral" title="Loading stock levels…" />;
  } else if (items.length === 0) {
    body = (
      <p className="muted panel__footnote">
        {lowOnly || activeFilter !== 'all' ? 'No ingredients match this filter.' : 'No ingredients yet.'}
      </p>
    );
  } else {
    body = (
      <StockTable
        items={items}
        onEdit={
          editActions
            ? (item, button) => {
                editButtonRef.current = button;
                setFeedback('');
                setEditing(item);
              }
            : undefined
        }
        onAdjust={
          adjust
            ? (item, button) => {
                adjustButtonRef.current = button;
                setFeedback('');
                setAdjusting(item);
              }
            : undefined
        }
      />
    );
  }

  return (
    <main className="page">
      <div className="page__title-row">
        <div>
          <h1 className="page__title">Inventory</h1>
        </div>
        <div className="page__actions">
          <button
            type="button"
            className="btn btn--outline-muted"
            aria-pressed={historyOpen}
            aria-controls="stock-history"
            onClick={() => {
              revealHistory.current = !historyOpen;
              setHistoryOpen(!historyOpen);
            }}
          >
            History
          </button>
          <button
            type="button"
            className="btn btn--outline-muted"
            aria-pressed={lowOnly}
            onClick={() => {
              setLowOnly((value) => !value);
              setPage(1);
            }}
          >
            Low stock only
          </button>
          <label htmlFor={filterId} className="visually-hidden">
            Ingredients
          </label>
          <select
            id={filterId}
            className="btn btn--outline-muted"
            value={activeFilter}
            onChange={(event) => {
              setActiveFilter(event.target.value as ActiveFilter);
              setPage(1);
            }}
          >
            <option value="all">All ingredients</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
          <button
            ref={newButtonRef}
            type="button"
            className="btn btn--primary"
            disabled={!ingredients}
            title={ingredients ? undefined : 'Not connected in this build'}
            onClick={() => {
              setFeedback('');
              setDialogOpen(true);
            }}
          >
            + New ingredient
          </button>
        </div>
      </div>

      {/* Always present, so screen readers announce new text politely. Empty until a create, an edit or an adjustment succeeds. */}
      <p className="page-feedback" aria-live="polite" aria-atomic="true">
        {feedback}
      </p>

      {ingredients ? (
        <NewIngredientDialog open={dialogOpen} service={ingredients} onOpenChange={setDialogOpen} onCreated={handleCreated} />
      ) : null}

      {editActions && editItem ? (
        <EditIngredientDialog
          item={editItem}
          updateIngredient={editActions.update}
          deactivateIngredient={editActions.deactivate}
          onClose={() => setEditing(null)}
          onChanged={handleIngredientChanged}
          onReload={reloadLevels}
        />
      ) : null}

      {adjust && adjustItem ? (
        <AdjustStockDialog
          item={adjustItem}
          adjustStock={adjust}
          onClose={() => setAdjusting(null)}
          onAdjusted={handleAdjusted}
          onReload={reloadStock}
        />
      ) : null}

      {stock.data !== null && error !== null ? (
        <div className="alert-banner" role="alert">
          <strong>{error.title}</strong>
          <span>
            {error.detail} The list shows the last stock levels that were loaded.
            {error.code ? ` Code: ${error.code}.` : ''}
          </span>
          {error.retry ? (
            <button type="button" className="btn btn--outline-muted" onClick={stock.retry}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {lowStock.data === null && alertsError === null ? <p className="muted small">Loading low-stock alerts…</p> : null}

      {alertsError !== null ? (
        <div className="alert-banner" role="alert">
          <strong>{alertsError.title}</strong>
          <span>
            {alertsError.detail}
            {lowStock.data !== null ? ' The banner shows the last alerts that were loaded.' : ''}
            {alertsError.code ? ` Code: ${alertsError.code}.` : ''}
          </span>
          {alertsError.retry ? (
            <button type="button" className="btn btn--outline-muted" onClick={lowStock.retry}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {alerts.length > 0 ? (
        <div className="alert-banner" role="status">
          <strong>
            {alerts.length} ingredient{alerts.length === 1 ? '' : 's'} at or below their low-stock threshold
          </strong>
          <span>
            {alerts
              .slice(0, ALERT_NAMES_SHOWN)
              .map((item) => item.ingredientName)
              .join(', ')}
            {alerts.length > ALERT_NAMES_SHOWN ? ` and ${alerts.length - ALERT_NAMES_SHOWN} more` : ''}
          </span>
        </div>
      ) : null}

      <section className="panel panel--flush" aria-label="Stock" aria-busy={stock.loading}>
        {body}
        {meta && meta.totalPages > 1 ? (
          <div className="panel__footnote">
            <span>
              Page {meta.number} of {meta.totalPages} · {meta.totalItems} ingredients
            </span>{' '}
            <button
              type="button"
              className="btn btn--outline-muted"
              disabled={stock.loading || meta.number <= 1}
              onClick={() => setPage(meta.number - 1)}
            >
              Previous
            </button>{' '}
            <button
              type="button"
              className="btn btn--outline-muted"
              disabled={stock.loading || meta.number >= meta.totalPages}
              onClick={() => setPage(meta.number + 1)}
            >
              Next
            </button>
          </div>
        ) : null}
      </section>

      {historyOpen ? <StockHistory key={historyKey} id="stock-history" service={service} revealRef={revealHistory} /> : null}
    </main>
  );
}
