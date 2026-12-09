import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { IngredientsService } from '../../api/ingredientsService';
import type { InventoryService, ListInventoryQuery } from '../../api/inventoryService';
import type { Ingredient } from '../../api/types';
import { StateMessage } from '../../components/StateMessage';
import { describeLoadError } from './loadErrors';
import { NewIngredientDialog } from './NewIngredientDialog';
import { StockHistory } from './StockHistory';
import { StockTable } from './StockTable';
import { useLoadedPage } from './useLoadedPage';

/** Rows per page of `GET /inventory` (the contract allows 1–100). */
export const INVENTORY_PAGE_SIZE = 50;

type ActiveFilter = 'all' | 'active' | 'inactive';

const ACTIVE_PARAM: Record<ActiveFilter, boolean | undefined> = { all: undefined, active: true, inactive: false };

interface InventoryStockPageProps {
  service: InventoryService;
  /** `POST /ingredients` for New ingredient. Left out, the button stays disabled. */
  ingredients?: IngredientsService | null;
}

/**
 * scr-04a in http mode: the stock levels of `GET /inventory`, with the `active` and `lowStock`
 * filters and paging, and History from `GET /inventory/movements`. New ingredient opens the same
 * form as in mock mode and, after a create, loads the stock levels again so the new ingredient
 * shows with 0 stock. Adjust and Edit are not connected in this build. The order of the rows is the
 * server's; the contract doesn't define one.
 */
export function InventoryStockPage({ service, ingredients = null }: InventoryStockPageProps) {
  const [page, setPage] = useState(1);
  const [lowOnly, setLowOnly] = useState(false);
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const filterId = useId();

  // Focus goes back to "+ New ingredient" whenever the dialog closes.
  useEffect(() => {
    if (wasOpen.current && !dialogOpen) newButtonRef.current?.focus();
    wasOpen.current = dialogOpen;
  }, [dialogOpen]);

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
  const alerts = items.filter((item) => item.ingredientActive && item.lowStock);

  function handleCreated(ingredient: Ingredient) {
    setFeedback(`${ingredient.name} created. It starts with 0 stock.`);
    setDialogOpen(false);
    // The new ingredient has a stock row now; read the current page again to show it.
    stock.retry();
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
    body = <StockTable items={items} />;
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
            className="btn btn--outline-quiet"
            aria-pressed={historyOpen}
            aria-controls="stock-history"
            onClick={() => setHistoryOpen((open) => !open)}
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

      {/* Always present, so screen readers announce new text politely. Empty until a create succeeds. */}
      <p className="page-feedback" aria-live="polite" aria-atomic="true">
        {feedback}
      </p>

      {ingredients ? (
        <NewIngredientDialog open={dialogOpen} service={ingredients} onOpenChange={setDialogOpen} onCreated={handleCreated} />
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

      {alerts.length > 0 ? (
        <div className="alert-banner" role="status">
          <strong>
            {alerts.length} ingredient{alerts.length === 1 ? '' : 's'} on this page at or below their low-stock threshold
          </strong>
          <span>{alerts.map((item) => item.ingredientName).join(', ')}</span>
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

      {historyOpen ? <StockHistory id="stock-history" service={service} ingredients={items} /> : null}
    </main>
  );
}
