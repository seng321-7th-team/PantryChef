import { useEffect, useRef, type ReactNode } from 'react';
import type { Order, OrderStatus } from '../../api/types';
import { Banner } from '../../components/Banner';
import { StateMessage } from '../../components/StateMessage';
import { OrderStatusBadge } from '../../components/StatusBadge';
import { type CancelSupport, useOrderCancelFlow } from '../orders/useOrderCancelFlow';
import {
  MY_ORDER_LISTS,
  type MyOrderList,
  type MyOrdersData,
  type MyOrdersService,
  useMyOpenOrders,
  type UseMyOpenOrdersOptions,
} from './useMyOpenOrders';

const clockFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/** How far an order is in the workflow; an order only moves forward. */
const PROGRESS: Partial<Record<OrderStatus, number>> = { PENDING: 0, PREPARING: 1, READY: 2 };

/**
 * One list for scr-02a: the orders of both queries, newest first (`createdAt`, then the higher
 * order number). The queries run side by side, so an order the chef moves on between them can be
 * in both; it is shown once, with the later status.
 */
function mergeMyOrders(data: MyOrdersData): Order[] {
  const byId = new Map<string, Order>();
  for (const list of MY_ORDER_LISTS) {
    for (const order of data[list].orders) {
      const seen = byId.get(order.id);
      if (!seen || (PROGRESS[order.status] ?? 0) > (PROGRESS[seen.status] ?? 0)) byId.set(order.id, order);
    }
  }
  return [...byId.values()].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.orderNumber - a.orderNumber,
  );
}

/**
 * One order row, as in scr-02a: number, table, items and status, and the cancel action after the
 * status badge when the panel offers one. The mock sample rows have no action.
 */
export function MyOrderRow({ order, action }: { order: Order; action?: ReactNode }) {
  return (
    <li className="row-list__row">
      <strong>#{order.orderNumber}</strong>
      <span className="muted">{order.tableLabel ? `Table ${order.tableLabel}` : 'No table'}</span>
      <span className="row-list__grow">{order.items.map((line) => `${line.quantity}× ${line.menuItemName}`).join(', ')}</span>
      <OrderStatusBadge status={order.status} />
      {action ? <span className="row-list__action">{action}</span> : null}
    </li>
  );
}

export type { CancelSupport } from '../orders/useOrderCancelFlow';

interface MyOpenOrdersPanelProps {
  service: MyOrdersService;
  /** The signed-in user's id (`GET /auth/me`), used as the `createdBy` filter. */
  userId: string;
  options?: UseMyOpenOrdersOptions;
  /** Cancel and late cancel on the rows; left out, the rows have no action. */
  cancel?: CancelSupport | null;
  /** A change reads the lists again at once, for example after an order was sent. */
  refreshSignal?: number;
}

/**
 * "My open orders" from the API (#156): the signed-in waiter's Pending and Preparing orders from
 * every date, and their orders created today (Europe/Istanbul) that are Ready, in one list.
 */
export function MyOpenOrdersPanel({ service, userId, options, cancel = null, refreshSignal = 0 }: MyOpenOrdersPanelProps) {
  const { state, refreshNow, retry, loadMore } = useMyOpenOrders(service, userId, options);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const seenSignal = useRef(refreshSignal);
  useEffect(() => {
    if (seenSignal.current === refreshSignal) return;
    seenSignal.current = refreshSignal;
    refreshNow();
  }, [refreshSignal, refreshNow]);
  const { data, loadState, loadError, refreshWarning, lastUpdatedAt, refreshing, loadingMore } = state;
  const lastUpdated = lastUpdatedAt ? clockFormat.format(lastUpdatedAt) : null;
  const orders = data ? mergeMyOrders(data) : [];
  // Lists that still have orders on later pages; one Load more asks each of them for its next page.
  const withMore: MyOrderList[] = data ? MY_ORDER_LISTS.filter((list) => data[list].orders.length < data[list].totalItems) : [];
  const totalItems = data ? data.active.totalItems + data.ready.totalItems : 0;
  const loadingMoreAny = MY_ORDER_LISTS.some((list) => loadingMore[list]);
  const empty = data !== null && orders.length === 0 && withMore.length === 0;
  const flow = useOrderCancelFlow({
    cancel,
    orders,
    loadedCount: state.loadedCount,
    failedCount: state.failedCount,
    refreshing,
    refreshWarning,
    refreshNow,
    headingRef,
  });

  return (
    <section className="panel" aria-labelledby="my-open-orders" aria-busy={loadState === 'loading' && !data}>
      <div className="panel__title-row">
        <h2 id="my-open-orders" ref={headingRef} tabIndex={-1} className="panel__title">
          My open orders
        </h2>
        <span className="small muted title-row__refresh">
          {lastUpdated ? `Updated ${lastUpdated}` : null}
          {data ? (
            <button type="button" className="btn btn--outline-quiet" onClick={refreshNow} disabled={refreshing}>
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          ) : null}
        </span>
      </div>

      {flow.notices}

      {refreshWarning && data && !flow.refreshFailedShown ? (
        <Banner
          role="status"
          title="Couldn't refresh your orders."
          detail={`${refreshWarning.title} Showing your orders from ${lastUpdated ?? 'the last update'}.`}
          code={refreshWarning.code}
        />
      ) : null}

      {loadState === 'loading' && !data ? <StateMessage tone="neutral" title="Loading your orders…" /> : null}

      {loadState === 'error' && loadError && !data ? (
        <StateMessage
          tone="error"
          title={loadError.title}
          detail={loadError.detail}
          code={loadError.code}
          action={
            <button type="button" className="button button--secondary" onClick={retry}>
              Retry
            </button>
          }
        />
      ) : null}

      {empty ? (
        <StateMessage
          tone="neutral"
          title="You have no open orders."
          detail="Your pending and preparing orders, and your orders that are ready today, appear here."
        />
      ) : null}

      {data && !empty ? (
        <>
          <ul className="row-list" aria-label="My open orders">
            {orders.map((order) => (
              <MyOrderRow key={order.id} order={order} action={flow.rowAction(order)} />
            ))}
          </ul>
          {withMore.length > 0 ? (
            <p className="small muted">
              Showing {orders.length} of {totalItems}{' '}
              <button
                type="button"
                className="btn btn--outline-quiet"
                aria-label="Load more of my open orders"
                disabled={loadingMoreAny}
                onClick={() => loadMore(withMore)}
              >
                {loadingMoreAny ? 'Loading…' : 'Load more'}
              </button>
            </p>
          ) : null}
        </>
      ) : null}

      {flow.dialog}
    </section>
  );
}
