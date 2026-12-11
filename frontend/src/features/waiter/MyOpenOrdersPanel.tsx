import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { OrdersService } from '../../api/ordersService';
import type { Order, OrderStatus } from '../../api/types';
import { Banner } from '../../components/Banner';
import { StateMessage } from '../../components/StateMessage';
import { OrderStatusBadge } from '../../components/StatusBadge';
import { cancelKindOf, type CancelNotice } from './cancelOrder';
import { CancelOrderDialog } from './CancelOrderDialog';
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

/** Cancel from the list (#156): `PATCH /orders/{orderId}/status` with `CANCELLED`. */
export interface CancelSupport {
  service: Pick<OrdersService, 'updateOrderStatus'>;
  /** The signed-in user may cancel Preparing and Ready orders (`ORDER_LATE_CANCEL`). */
  canLateCancel: boolean;
  /** One key per cancel request; tests pass their own. */
  createIdempotencyKey?: () => string;
}

const randomKey = () => crypto.randomUUID();

/**
 * A refresh the panel asked for after a cancel answer. It is answered by the next refresh that ends
 * with the lists shown (`loadedCount` above `since.loaded`), which ends the check, or that fails
 * (`failedCount` above `since.failed`). Orders in `unconfirmed` got an unclear answer: their
 * cancellation may have been recorded, so no new cancel is offered for them until a refresh succeeds.
 * `failedBefore`: a failure was already shown when this refresh was asked for, and stays shown.
 */
interface RefreshCheck {
  since: { loaded: number; failed: number };
  unconfirmed: ReadonlyMap<string, number>;
  failedBefore: boolean;
}

interface MyOpenOrdersPanelProps {
  service: MyOrdersService;
  /** The signed-in user's id (`GET /auth/me`), used as the `createdBy` filter. */
  userId: string;
  options?: UseMyOpenOrdersOptions;
  /** Cancel and late cancel on the rows; left out, the rows have no action. */
  cancel?: CancelSupport | null;
}

/**
 * "My open orders" from the API (#156): the signed-in waiter's Pending and Preparing orders from
 * every date, and their orders created today (Europe/Istanbul) that are Ready, in one list.
 */
export function MyOpenOrdersPanel({ service, userId, options, cancel = null }: MyOpenOrdersPanelProps) {
  const { state, refreshNow, retry, loadMore } = useMyOpenOrders(service, userId, options);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [cancelMessage, setCancelMessage] = useState('');
  const [cancelAlert, setCancelAlert] = useState<CancelNotice | null>(null);
  const [check, setCheck] = useState<RefreshCheck | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const wasCancelling = useRef(false);

  // Focus goes back to the row's button when the dialog closes, or to the heading if the row left.
  useEffect(() => {
    if (wasCancelling.current && cancelling === null) {
      const button = cancelButtonRef.current;
      if (button?.isConnected) button.focus();
      else headingRef.current?.focus();
    }
    wasCancelling.current = cancelling !== null;
  }, [cancelling]);

  const { loadedCount, failedCount } = state;
  // Read from the counts on every render: a successful refresh ends the check, a failed one is shown.
  const activeCheck = check !== null && loadedCount <= check.since.loaded ? check : null;
  const checkFailed = activeCheck !== null && (activeCheck.failedBefore || failedCount > activeCheck.since.failed);

  /**
   * Reads the list again after a cancel answer; an unconfirmed order gets no cancel until it succeeds.
   * A failure that is already shown stays shown while the new attempt runs.
   */
  function requestRefresh(unconfirmed?: Order) {
    const orders = new Map(activeCheck?.unconfirmed ?? []);
    if (unconfirmed) orders.set(unconfirmed.id, unconfirmed.orderNumber);
    setCheck({ since: { loaded: loadedCount, failed: failedCount }, unconfirmed: orders, failedBefore: checkFailed });
    refreshNow();
  }

  function openCancel(order: Order, button: HTMLButtonElement) {
    cancelButtonRef.current = button;
    setCancelMessage('');
    setCancelAlert(null);
    setCancelling(order);
  }

  function cancelAction(order: Order): ReactNode {
    if (!cancel) return null;
    const kind = cancelKindOf(order);
    if (kind === null) return null;
    if (activeCheck?.unconfirmed.has(order.id)) return <span className="muted small">Cancellation not confirmed</span>;
    if (kind === 'late' && !cancel.canLateCancel) return <span className="muted small">Ask a manager to cancel</span>;
    return (
      <button
        type="button"
        className="btn btn--outline-muted"
        aria-label={`${kind === 'late' ? 'Late cancel' : 'Cancel'} order #${order.orderNumber}`}
        disabled={cancelling !== null}
        onClick={(event) => openCancel(order, event.currentTarget)}
      >
        {kind === 'late' ? 'Late cancel' : 'Cancel'}
      </button>
    );
  }
  const { data, loadState, loadError, refreshWarning, lastUpdatedAt, refreshing, loadingMore } = state;
  const lastUpdated = lastUpdatedAt ? clockFormat.format(lastUpdatedAt) : null;
  const orders = data ? mergeMyOrders(data) : [];
  // Lists that still have orders on later pages; one Load more asks each of them for its next page.
  const withMore: MyOrderList[] = data ? MY_ORDER_LISTS.filter((list) => data[list].orders.length < data[list].totalItems) : [];
  const totalItems = data ? data.active.totalItems + data.ready.totalItems : 0;
  const loadingMoreAny = MY_ORDER_LISTS.some((list) => loadingMore[list]);
  const empty = data !== null && orders.length === 0 && withMore.length === 0;
  // The order of the open dialog as the list shows it now, so the dialog follows a status change.
  const liveCancelling = cancelling ? orders.find((order) => order.id === cancelling.id) : undefined;

  return (
    <section className="panel" aria-labelledby="my-open-orders" aria-busy={loadState === 'loading' && !data}>
      <div className="panel__title-row">
        <h2 id="my-open-orders" ref={headingRef} tabIndex={-1} className="panel__title">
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

      {/* Always present, so screen readers announce a cancellation politely. */}
      <p className="page-feedback" aria-live="polite" aria-atomic="true">
        {cancelMessage}
      </p>
      {cancelAlert ? <Banner role="alert" title={cancelAlert.title} detail={cancelAlert.detail} code={cancelAlert.code} /> : null}

      {activeCheck !== null && checkFailed ? (
        <Banner
          role="alert"
          title="The list couldn't be refreshed."
          detail={[
            refreshWarning?.title ?? '',
            activeCheck.unconfirmed.size > 0
              ? `${[...activeCheck.unconfirmed.values()].map((n) => `Order #${n}`).join(', ')} may already be cancelled; cancelling stays unavailable until the list is refreshed.`
              : '',
            'The orders below may be out of date.',
          ]
            .filter(Boolean)
            .join(' ')}
          code={refreshWarning?.code}
        >
          <button type="button" className="btn btn--outline-muted" onClick={() => requestRefresh()} disabled={refreshing}>
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </Banner>
      ) : null}

      {refreshWarning && data && !checkFailed ? (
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
              <MyOrderRow key={order.id} order={order} action={cancelAction(order)} />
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

      {cancel && cancelling ? (
        <CancelOrderDialog
          order={liveCancelling ?? cancelling}
          kind={cancelKindOf(liveCancelling ?? cancelling) ?? 'normal'}
          canLateCancel={cancel.canLateCancel}
          service={cancel.service}
          createKey={cancel.createIdempotencyKey ?? randomKey}
          onClose={() => setCancelling(null)}
          onCancelled={(order) => {
            setCancelMessage(`Order #${order.orderNumber} cancelled.`);
            setCancelling(null);
            requestRefresh();
          }}
          onPanelAlert={(alert) => {
            setCancelAlert(alert);
            setCancelling(null);
          }}
          onRefresh={(unconfirmed) => requestRefresh(unconfirmed ? cancelling : undefined)}
        />
      ) : null}
    </section>
  );
}
