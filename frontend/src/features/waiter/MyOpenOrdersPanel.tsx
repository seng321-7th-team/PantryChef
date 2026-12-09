import type { Order } from '../../api/types';
import { Banner } from '../../components/Banner';
import { StateMessage } from '../../components/StateMessage';
import { OrderStatusBadge } from '../../components/StatusBadge';
import { type MyOrderList, type MyOrdersService, useMyOpenOrders, type UseMyOpenOrdersOptions } from './useMyOpenOrders';

const clockFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

const LIST_TEXT: Record<MyOrderList, { title: string; empty: string }> = {
  active: { title: 'Pending and preparing', empty: 'No pending or preparing orders.' },
  ready: { title: 'Ready today', empty: 'No orders ready today.' },
};

/** One order row, as in scr-02a. Cancel isn't connected in this build. */
export function MyOrderRow({ order }: { order: Order }) {
  return (
    <li className="row-list__row">
      <strong>#{order.orderNumber}</strong>
      {order.tableLabel ? <span className="muted">Table {order.tableLabel}</span> : null}
      <span className="row-list__grow">{order.items.map((line) => `${line.quantity}× ${line.menuItemName}`).join(', ')}</span>
      <OrderStatusBadge status={order.status} />
      <span className="row-list__action">
        {order.status === 'PENDING' ? (
          <button type="button" className="btn btn--outline-muted" disabled title="Not connected in this build">
            Cancel
          </button>
        ) : (
          <span className="muted small">Ask a manager to cancel</span>
        )}
      </span>
    </li>
  );
}

interface MyOpenOrdersPanelProps {
  service: MyOrdersService;
  /** The signed-in user's id (`GET /auth/me`), used as the `createdBy` filter. */
  userId: string;
  options?: UseMyOpenOrdersOptions;
}

/**
 * "My open orders" from the API (#156): the signed-in waiter's Pending and Preparing orders from
 * every date, and their orders created today (Europe/Istanbul) that are Ready.
 */
export function MyOpenOrdersPanel({ service, userId, options }: MyOpenOrdersPanelProps) {
  const { state, refreshNow, retry, loadMore } = useMyOpenOrders(service, userId, options);
  const { data, loadState, loadError, refreshWarning, lastUpdatedAt, refreshing, loadingMore } = state;
  const lastUpdated = lastUpdatedAt ? clockFormat.format(lastUpdatedAt) : null;
  const empty = data !== null && data.active.totalItems === 0 && data.ready.totalItems === 0;

  return (
    <section className="panel" aria-labelledby="my-open-orders" aria-busy={loadState === 'loading' && !data}>
      <div className="panel__title-row">
        <h2 id="my-open-orders" className="panel__title">
          My open orders
        </h2>
        <span className="small muted">
          {lastUpdated ? `Updated ${lastUpdated}` : null}
          {data ? (
            <button type="button" className="btn btn--outline-quiet" onClick={refreshNow} disabled={refreshing}>
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          ) : null}
        </span>
      </div>

      {refreshWarning && data ? (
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

      {data && !empty
        ? (['active', 'ready'] as const).map((list) => {
            const { orders, totalItems } = data[list];
            const headingId = `my-orders-${list}`;
            return (
              <section key={list} aria-labelledby={headingId}>
                <h3 id={headingId} className="section-hint">
                  {LIST_TEXT[list].title} <span aria-label={`${totalItems} orders`}>({totalItems})</span>
                </h3>
                {orders.length === 0 ? (
                  <p className="muted small">{LIST_TEXT[list].empty}</p>
                ) : (
                  <ul className="row-list">
                    {orders.map((order) => (
                      <MyOrderRow key={order.id} order={order} />
                    ))}
                  </ul>
                )}
                {orders.length < totalItems ? (
                  <p className="small muted">
                    Showing {orders.length} of {totalItems}{' '}
                    <button
                      type="button"
                      className="btn btn--outline-quiet"
                      aria-label={`Load more ${LIST_TEXT[list].title.toLowerCase()} orders`}
                      disabled={loadingMore[list]}
                      onClick={() => loadMore(list)}
                    >
                      {loadingMore[list] ? 'Loading…' : 'Load more'}
                    </button>
                  </p>
                ) : null}
              </section>
            );
          })
        : null}
    </section>
  );
}
