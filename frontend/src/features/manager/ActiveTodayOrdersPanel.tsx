import { useRef } from 'react';
import type { OrdersService } from '../../api/ordersService';
import { Banner } from '../../components/Banner';
import { StateMessage } from '../../components/StateMessage';
import { OrdersTable } from '../orders/OrdersTable';
import { useOrderCancelFlow, type CancelSupport } from '../orders/useOrderCancelFlow';
import { mergeGroups } from './activeTodayOrders';
import { useActiveTodayOrders, type UseActiveTodayOrdersOptions } from './useActiveTodayOrders';

const clockFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

interface ActiveTodayOrdersPanelProps {
  /** `GET /orders` for the list and `PATCH /orders/{orderId}/status` for Cancel and Late cancel. */
  service: Pick<OrdersService, 'listOrders' | 'updateOrderStatus'>;
  /** From `canLateCancel(user)`: a manager may cancel Preparing and Ready orders. */
  canLateCancel: boolean;
  createIdempotencyKey?: () => string;
  options?: UseActiveTodayOrdersOptions;
  /** `waiter`: the signed-in waiter's own orders (`options.createdBy`) on the Orders screen (#256). */
  viewer?: 'manager' | 'waiter';
}

/**
 * "Active & today's orders" of Orders & audit (scr-05a, #135, decision of 11 Dec): Pending and
 * Preparing orders from every date, and Ready and Cancelled orders created today (Europe/Istanbul),
 * newest first. Pending orders can be cancelled (reason optional); Preparing and Ready orders get a
 * late cancellation (reason required); Cancelled rows are read-only. The cancel flow is the one of
 * My open orders (#237).
 */
export function ActiveTodayOrdersPanel({ service, canLateCancel, createIdempotencyKey, options, viewer = 'manager' }: ActiveTodayOrdersPanelProps) {
  const own = viewer === 'waiter';
  const description = own
    ? "Your pending and preparing orders from any day, and your orders ready or cancelled today."
    : "Pending and preparing orders from any day, and today's ready and cancelled orders.";
  const { state, refreshNow, retry, loadMore } = useActiveTodayOrders(service, options);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { data, loadState, loadError, refreshWarning, lastUpdatedAt, refreshing, loadingMore } = state;
  const merged = data ? mergeGroups(data) : null;
  const orders = merged?.orders ?? [];
  const cancel: CancelSupport = { service, canLateCancel, ...(createIdempotencyKey ? { createIdempotencyKey } : {}) };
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
  const lastUpdated = lastUpdatedAt ? clockFormat.format(lastUpdatedAt) : null;
  const empty = merged !== null && orders.length === 0 && !merged.hasMore;

  return (
    <section className="panel panel--flush split__main" aria-labelledby="active-today-orders" aria-busy={loadState === 'loading' && !data}>
      <div className="panel__title-row panel__title-row--padded">
        <div>
          <h2 id="active-today-orders" ref={headingRef} tabIndex={-1} className="panel__title">
            Active &amp; today&apos;s orders
          </h2>
          <p className="small muted">{description}</p>
          {own ? <p className="small muted">Late cancel: only a manager or authorized waiter</p> : null}
        </div>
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
          title="Couldn't refresh the orders."
          detail={`${refreshWarning.title} Showing the orders from ${lastUpdated ?? 'the last update'}.`}
          code={refreshWarning.code}
        />
      ) : null}

      {loadState === 'loading' && !data ? <StateMessage tone="neutral" title="Loading orders…" /> : null}

      {loadState === 'error' && loadError && !data ? (
        <StateMessage
          tone="error"
          title={loadError.title}
          detail={loadError.detail}
          code={loadError.code}
          action={
            <button type="button" className="btn btn--primary" onClick={retry}>
              Retry
            </button>
          }
        />
      ) : null}

      {empty ? (
        <StateMessage
          tone="neutral"
          title={own ? 'You have no active orders, and none ready or cancelled today.' : 'No active orders, and no orders ready or cancelled today.'}
          detail={own ? 'The orders you send from New order appear here.' : "Pending and preparing orders from any day, and today's ready and cancelled orders, appear here."}
        />
      ) : null}

      {merged && !empty ? (
        <>
          <OrdersTable
            orders={orders}
            viewer={viewer}
            showRecipeVersions={!own}
            showDetails={!own}
            showCreated
            actionFor={flow.rowAction}
          />
          {merged.hasMore ? (
            <p className="small muted panel__footnote">
              Showing {orders.length} of {merged.totalItems}{' '}
              <button
                type="button"
                className="btn btn--outline-quiet"
                aria-label="Load more orders"
                disabled={loadingMore}
                onClick={loadMore}
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </p>
          ) : null}
        </>
      ) : null}

      {flow.dialog}
    </section>
  );
}
