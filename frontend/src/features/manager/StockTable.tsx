import type { InventoryItem } from '../../api/types';
import { CellLabel } from '../../components/CellLabel';
import { StockBadge, type StockLevel } from '../../components/StatusBadge';

const numberFormat = new Intl.NumberFormat('en-US', { useGrouping: false });

function stockLevel(item: InventoryItem): StockLevel {
  if (item.available === 0) return 'OUT';
  return item.lowStock ? 'LOW' : 'OK';
}

/**
 * The stock table of scr-04a, shared by the sample screen (mock mode) and the `GET /inventory` screen
 * (http mode). Edit is enabled only when `onEdit` is given (http mode with `PUT` and
 * `DELETE /ingredients/{ingredientId}`), and Adjust only when `onAdjust` is given (http mode with
 * `POST /inventory/adjustments`). An inactive ingredient shows "Inactive" in Status (scr-04i).
 */
export function StockTable({
  items,
  onEdit,
  onAdjust,
}: {
  items: readonly InventoryItem[];
  /** Opens Edit ingredient for the row; the button is passed so focus can return to it. */
  onEdit?: ((item: InventoryItem, button: HTMLButtonElement) => void) | undefined;
  /** Opens Adjust stock for the row; the button is passed so focus can return to it. */
  onAdjust?: ((item: InventoryItem, button: HTMLButtonElement) => void) | undefined;
}) {
  return (
    // Explicit roles keep the table semantics when narrow screens show the rows as cards.
    <table className="table table--stack table--stack-wide" role="table">
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            Ingredient
          </th>
          <th scope="col" role="columnheader">
            Unit
          </th>
          <th scope="col" role="columnheader" className="num">
            On hand <span className="table__sub">physical</span>
          </th>
          <th scope="col" role="columnheader" className="num">
            Reserved <span className="table__sub">pending orders</span>
          </th>
          <th scope="col" role="columnheader" className="num">
            Available <span className="table__sub">on hand − reserved</span>
          </th>
          <th scope="col" role="columnheader" className="num">
            Threshold
          </th>
          <th scope="col" role="columnheader">
            Status
          </th>
          <th scope="col" role="columnheader">
            <span className="visually-hidden">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {items.map((item) => (
          <tr key={item.ingredientId} role="row">
            <th scope="row" role="rowheader" className="table__plain table__title">
              {item.ingredientName}
            </th>
            <td role="cell" className="muted">
              <CellLabel>Unit</CellLabel>
              {item.unit}
            </td>
            <td role="cell" className="num">
              <CellLabel>On hand (physical)</CellLabel>
              {numberFormat.format(item.onHand)}
              <span className="cell-unit" aria-hidden="true">
                {item.unit}
              </span>
            </td>
            <td role="cell" className="num muted">
              <CellLabel>Reserved (pending orders)</CellLabel>
              {numberFormat.format(item.reserved)}
              <span className="cell-unit" aria-hidden="true">
                {item.unit}
              </span>
            </td>
            <td role="cell" className="num">
              <CellLabel>Available (on hand − reserved)</CellLabel>
              <strong>{numberFormat.format(item.available)}</strong>
              <span className="cell-unit" aria-hidden="true">
                {item.unit}
              </span>
            </td>
            <td role="cell" className="num muted">
              <CellLabel>Threshold</CellLabel>
              {numberFormat.format(item.lowStockThreshold)}
              <span className="cell-unit" aria-hidden="true">
                {item.unit}
              </span>
            </td>
            <td role="cell">
              <CellLabel>Status</CellLabel>
              {item.ingredientActive ? <StockBadge level={stockLevel(item)} /> : <span className="badge badge--inactive">Inactive</span>}
            </td>
            <td role="cell" className="table__action">
              {onEdit ? (
                <button
                  type="button"
                  className="btn btn--outline-muted"
                  aria-label={`Edit ingredient: ${item.ingredientName}`}
                  onClick={(event) => onEdit(item, event.currentTarget)}
                >
                  Edit
                </button>
              ) : (
                <button type="button" className="btn btn--outline-muted" disabled title="Not connected in this build">
                  Edit
                </button>
              )}
              {onAdjust ? (
                <button
                  type="button"
                  className="btn btn--outline-muted"
                  aria-label={`Adjust stock: ${item.ingredientName}`}
                  onClick={(event) => onAdjust(item, event.currentTarget)}
                >
                  Adjust
                </button>
              ) : (
                <button type="button" className="btn btn--outline-muted" disabled title="Not connected in this build">
                  Adjust
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
