import { useCallback, useState, useEffect, useRef, type RefObject } from 'react';
import type { InventoryService } from '../../api/inventoryService';
import type { StockMovement, StockMovementType } from '../../api/types';
import { CellLabel } from '../../components/CellLabel';
import { StateMessage } from '../../components/StateMessage';
import { describeLoadError } from './loadErrors';
import { useLoadedPage } from './useLoadedPage';

/** Movements per page of `GET /inventory/movements` (newest first). */
export const HISTORY_PAGE_SIZE = 20;

const TYPE_LABEL: Record<StockMovementType, string> = {
  RESERVE: 'Reserved',
  RELEASE: 'Released',
  CONSUME: 'Consumed',
  ADJUSTMENT: 'Adjusted',
};

const numberFormat = new Intl.NumberFormat('en-US', { useGrouping: false, signDisplay: 'exceptZero' });
const plainNumber = new Intl.NumberFormat('en-US', { useGrouping: false });
const timeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'short', timeStyle: 'short' });

/** `PURCHASE_RECEIVED` → "Purchase received". Display text only. */
function reasonText(movement: StockMovement): string {
  if (!movement.reason) return '';
  const words = movement.reason.toLowerCase().replaceAll('_', ' ');
  const reason = words.charAt(0).toUpperCase() + words.slice(1);
  return movement.note ? `${reason}: ${movement.note}` : reason;
}

interface StockHistoryProps {
  id: string;
  service: InventoryService;
  /** True when the history was just opened: scroll to it once its first answer is shown. */
  revealRef?: RefObject<boolean>;
}

/**
 * History of scr-04a in http mode: `GET /inventory/movements` (managers only), newest first. Each movement
 * carries the ingredient name (current) and the unit of its own quantities (contract 0.5.0), so a movement
 * of an ingredient that is not on the stock table's current page reads the same.
 */
export function StockHistory({ id, service, revealRef }: StockHistoryProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [page, setPage] = useState(1);
  const load = useCallback(
    (signal: AbortSignal) => service.listMovements({ page, size: HISTORY_PAGE_SIZE }, { signal }),
    [service, page],
  );
  const history = useLoadedPage(load);
  const meta = history.data?.page;
  const error = history.error === null ? null : describeLoadError(history.error, 'stock history');

  // Waits for the answer: before it the page is too short to bring the history to the top.
  const answered = history.data !== null || error !== null;
  useEffect(() => {
    if (!answered || !revealRef?.current) return;
    revealRef.current = false;
    sectionRef.current?.scrollIntoView?.({ block: 'start' });
  }, [answered, revealRef]);

  let body;
  if (history.data === null && error !== null) {
    body = (
      <StateMessage
        tone="error"
        title={error.title}
        detail={error.detail}
        code={error.code}
        action={
          error.retry ? (
            <button type="button" className="btn btn--primary" onClick={history.retry}>
              Retry
            </button>
          ) : undefined
        }
      />
    );
  } else if (history.data === null) {
    body = <StateMessage tone="neutral" title="Loading stock history…" />;
  } else if (history.data.items.length === 0) {
    body = <p className="muted panel__footnote">No stock movements yet.</p>;
  } else {
    body = (
      <table className="table table--stack" role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              When
            </th>
            <th scope="col" role="columnheader">
              Ingredient
            </th>
            <th scope="col" role="columnheader">
              Type
            </th>
            <th scope="col" role="columnheader" className="num">
              Change
            </th>
            <th scope="col" role="columnheader" className="num">
              On hand after
            </th>
            <th scope="col" role="columnheader" className="num">
              Reserved after
            </th>
            <th scope="col" role="columnheader">
              Reason
            </th>
            <th scope="col" role="columnheader">
              By
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {history.data.items.map((movement) => {
            const unit = ` ${movement.unit}`;
            return (
              <tr key={movement.id} role="row">
                <td role="cell">
                  <CellLabel>When</CellLabel>
                  <time dateTime={movement.createdAt}>{timeFormat.format(new Date(movement.createdAt))}</time>
                </td>
                <th scope="row" role="rowheader" className="table__plain">
                  {movement.ingredientName}
                </th>
                <td role="cell">
                  <CellLabel>Type</CellLabel>
                  {TYPE_LABEL[movement.type]}
                </td>
                <td role="cell" className="num">
                  <CellLabel>Change</CellLabel>
                  {numberFormat.format(movement.quantity)}
                  {unit}
                </td>
                <td role="cell" className="num muted">
                  <CellLabel>On hand after</CellLabel>
                  {plainNumber.format(movement.onHandAfter)}
                  {unit}
                </td>
                <td role="cell" className="num muted">
                  <CellLabel>Reserved after</CellLabel>
                  {plainNumber.format(movement.reservedAfter)}
                  {unit}
                </td>
                <td role="cell" className="muted">
                  <CellLabel>Reason</CellLabel>
                  {reasonText(movement)}
                </td>
                <td role="cell" className="muted">
                  <CellLabel>By</CellLabel>
                  {movement.performedBy.fullName}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  return (
    <section ref={sectionRef} id={id} className="panel panel--flush" aria-label="Stock history" aria-busy={history.loading}>
      <h2 className="panel__title panel__title--padded">Stock history</h2>
      {history.data !== null && error !== null ? (
        <div className="alert-banner" role="alert">
          <strong>{error.title}</strong>
          <span>
            {error.detail} The list shows the last history that was loaded.
            {error.code ? ` Code: ${error.code}.` : ''}
          </span>
          {error.retry ? (
            <button type="button" className="btn btn--outline-muted" onClick={history.retry}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {body}
      {meta && meta.totalPages > 1 ? (
        <div className="panel__footnote">
          <span>
            Page {meta.number} of {meta.totalPages}
          </span>{' '}
          <button
            type="button"
            className="btn btn--outline-muted"
            disabled={history.loading || meta.number <= 1}
            onClick={() => setPage(meta.number - 1)}
          >
            Newer
          </button>{' '}
          <button
            type="button"
            className="btn btn--outline-muted"
            disabled={history.loading || meta.number >= meta.totalPages}
            onClick={() => setPage(meta.number + 1)}
          >
            Older
          </button>
        </div>
      ) : null}
    </section>
  );
}
