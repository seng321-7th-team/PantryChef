import type { ReactNode } from 'react';
import { RESTAURANT_TIME_ZONE } from '../../api/restaurantDay';
import type { Order } from '../../api/types';
import { CellLabel } from '../../components/CellLabel';
import { OrderStatusBadge } from '../../components/StatusBadge';

interface OrdersTableProps {
  orders: Order[];
  /** Show the recipe version of each item, as in the manager frame scr-05a. */
  showRecipeVersions?: boolean;
  /** Late cancel is offered to managers; the waiter frame scr-05c shows it disabled. */
  viewer: 'waiter' | 'manager';
  /** Created time, creator and total as extra columns (the manager's list from the API). */
  showDetails?: boolean;
  /** The created time alone, for a list of one user's orders from different days. */
  showCreated?: boolean;
  /** The action of each row. Without it, the sample screens' disabled cancel buttons are shown. */
  actionFor?: (order: Order) => ReactNode;
}

/** Date and time in the restaurant's zone, so an order of an earlier day shows its date. */
const createdFormat = new Intl.DateTimeFormat('en-GB', { timeZone: RESTAURANT_TIME_ZONE, dateStyle: 'short', timeStyle: 'short' });
const priceFormat = (price: number) => `${price.toFixed(2)} TRY`;

function lineText(line: Order['items'][number], withVersions: boolean): string {
  return `${line.quantity}× ${line.menuItemName}${withVersions ? ` (v${line.recipeVersion})` : ''}`;
}

/**
 * Order table of scr-05a / scr-05c. The sample screens show the cancel actions disabled; the
 * manager's list from the API passes `actionFor` and `showDetails`.
 */
export function OrdersTable({ orders, showRecipeVersions = false, viewer, showDetails = false, showCreated = showDetails, actionFor }: OrdersTableProps) {
  return (
    // Explicit roles keep the table semantics when narrow screens show the rows as cards.
    <table className="table table--stack table--orders" role="table">
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            Order
          </th>
          {showCreated ? (
            <th scope="col" role="columnheader">
              Created
            </th>
          ) : null}
          {showDetails ? (
            <th scope="col" role="columnheader">
              Created by
            </th>
          ) : null}
          <th scope="col" role="columnheader">
            Table
          </th>
          <th scope="col" role="columnheader">
            Items
          </th>
          {showDetails ? (
            <th scope="col" role="columnheader" className="num">
              Total
            </th>
          ) : null}
          <th scope="col" role="columnheader">
            Status
          </th>
          <th scope="col" role="columnheader">
            <span className="visually-hidden">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {orders.map((order) => (
          <tr key={order.id} role="row">
            <th scope="row" role="rowheader" className="table__title">
              #{order.orderNumber}
            </th>
            {showCreated ? (
              <td role="cell" className="muted table__inline">
                <CellLabel>Created</CellLabel>
                <time dateTime={order.createdAt}>{createdFormat.format(new Date(order.createdAt))}</time>
              </td>
            ) : null}
            {showDetails ? (
              <td role="cell" className="muted table__inline">
                <CellLabel>Created by</CellLabel>
                {order.createdBy.fullName}
              </td>
            ) : null}
            <td role="cell" className="muted table__inline">
              <CellLabel>Table</CellLabel>
              {/* The waiter's list says so, like My open orders; the manager's lists stay as they were. */}
              {order.tableLabel || (viewer === 'waiter' ? 'No table' : null)}
            </td>
            <td role="cell" className="table__wide">
              <CellLabel>Items</CellLabel>
              <ul className="item-lines">
                {order.items.map((line) => (
                  <li key={line.id}>{lineText(line, showRecipeVersions)}</li>
                ))}
              </ul>
            </td>
            {showDetails ? (
              <td role="cell" className="num">
                <CellLabel>Total</CellLabel>
                {priceFormat(order.totalPrice)}
              </td>
            ) : null}
            <td role="cell" className="table__status">
              <CellLabel>Status</CellLabel>
              <OrderStatusBadge status={order.status} />
            </td>
            <td role="cell" className="table__action">
              {actionFor ? actionFor(order) : null}
              {!actionFor && order.status === 'PENDING' ? (
                <button type="button" className="btn btn--outline-muted" disabled title="Not connected in this build">
                  Cancel…
                </button>
              ) : null}
              {!actionFor && (order.status === 'PREPARING' || order.status === 'READY') ? (
                <button
                  type="button"
                  className={viewer === 'manager' ? 'btn btn--outline-danger' : 'btn btn--disabled'}
                  disabled
                  title={viewer === 'manager' ? 'Not connected in this build' : 'Needs ORDER_LATE_CANCEL'}
                >
                  Late cancel…
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
