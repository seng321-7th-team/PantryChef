import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { ErrorView } from '../kitchen/kitchenModel';
import type { OrdersService } from '../../api/ordersService';
import { randomUuid } from '../../api/randomUuid';
import type { Order } from '../../api/types';
import { Banner } from '../../components/Banner';
import { cancelKindOf, type CancelNotice } from '../waiter/cancelOrder';
import { CancelOrderDialog } from '../waiter/CancelOrderDialog';

/** Cancel from an order list: `PATCH /orders/{orderId}/status` with `CANCELLED` (#156, #135). */
export interface CancelSupport {
  service: Pick<OrdersService, 'updateOrderStatus'>;
  /** The signed-in user may cancel Preparing and Ready orders (`canLateCancel`). */
  canLateCancel: boolean;
  /** One key per cancel request; tests pass their own. */
  createIdempotencyKey?: () => string;
  /**
   * A cancel answer changed, or may have changed, an order (the same answers that read the list
   * again), so a caller can reload what depends on orders, such as the menu portions.
   */
  onOrdersChanged?: () => void;
}

const randomKey = () => randomUuid();

/**
 * A refresh the list asked for after a cancel answer. It is answered by the next refresh that ends
 * with the list shown (`loadedCount` above `since.loaded`), which ends the check, or that fails
 * (`failedCount` above `since.failed`). Orders in `unconfirmed` got an unclear answer: their
 * cancellation may have been recorded, so no new cancel is offered for them until a refresh succeeds.
 * `failedBefore`: a failure was already shown when this refresh was asked for, and stays shown.
 */
interface RefreshCheck {
  since: { loaded: number; failed: number };
  unconfirmed: ReadonlyMap<string, number>;
  failedBefore: boolean;
}

export interface OrderCancelFlowInput {
  /** Cancel and late cancel on the rows; `null`, the rows have no action. */
  cancel: CancelSupport | null;
  /** The orders the list shows now, so an open dialog follows a status change. */
  orders: readonly Order[];
  /** Counts of the list's finished and failed refreshes (they only grow). */
  loadedCount: number;
  failedCount: number;
  refreshing: boolean;
  /** Why the last refresh failed, if it did. */
  refreshWarning: ErrorView | null;
  refreshNow: () => void;
  /** Gets focus when the dialog closes and the row's button is gone. */
  headingRef: RefObject<HTMLElement | null>;
}

/**
 * The cancel flow of an order list, shared by My open orders (#156) and the manager's list (#135):
 * the row action, the cancel dialog and the notices after an answer. Each answer that reads the list
 * again starts a check; an order whose cancellation got an unclear answer offers no new cancel until
 * a refresh succeeds, and a failed refresh is shown with a Refresh action.
 */
export function useOrderCancelFlow({
  cancel,
  orders,
  loadedCount,
  failedCount,
  refreshing,
  refreshWarning,
  refreshNow,
  headingRef,
}: OrderCancelFlowInput) {
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [cancelMessage, setCancelMessage] = useState('');
  const [cancelAlert, setCancelAlert] = useState<CancelNotice | null>(null);
  const [check, setCheck] = useState<RefreshCheck | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasCancelling = useRef(false);

  // Focus goes back to the row's button when the dialog closes, or to the heading if the row left.
  useEffect(() => {
    if (wasCancelling.current && cancelling === null) {
      const button = cancelButtonRef.current;
      if (button?.isConnected) button.focus();
      else headingRef.current?.focus();
    }
    wasCancelling.current = cancelling !== null;
  }, [cancelling, headingRef]);

  // Read from the counts on every render: a successful refresh ends the check, a failed one is shown.
  const activeCheck = check !== null && loadedCount <= check.since.loaded ? check : null;
  const checkFailed = activeCheck !== null && (activeCheck.failedBefore || failedCount > activeCheck.since.failed);

  /**
   * Reads the list again after a cancel answer; an unconfirmed order gets no cancel until it succeeds.
   * A failure that is already shown stays shown while the new attempt runs.
   */
  function requestRefresh(unconfirmed?: Order) {
    const pending = new Map(activeCheck?.unconfirmed ?? []);
    if (unconfirmed) pending.set(unconfirmed.id, unconfirmed.orderNumber);
    setCheck({ since: { loaded: loadedCount, failed: failedCount }, unconfirmed: pending, failedBefore: checkFailed });
    refreshNow();
  }

  function openCancel(order: Order, button: HTMLButtonElement) {
    cancelButtonRef.current = button;
    setCancelMessage('');
    setCancelAlert(null);
    setCancelling(order);
  }

  /** The row's cancel action: Cancel, Late cancel, or a short note when none is offered. */
  function rowAction(order: Order): ReactNode {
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

  const notices = (
    <>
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
    </>
  );

  // The order of the open dialog as the list shows it now, so the dialog follows a status change.
  const liveCancelling = cancelling ? orders.find((order) => order.id === cancelling.id) : undefined;
  const dialog =
    cancel && cancelling ? (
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
          cancel.onOrdersChanged?.();
        }}
        onPanelAlert={(alert) => {
          setCancelAlert(alert);
          setCancelling(null);
        }}
        onRefresh={(unconfirmed) => {
          requestRefresh(unconfirmed ? cancelling : undefined);
          cancel.onOrdersChanged?.();
        }}
      />
    ) : null;

  return {
    rowAction,
    /** The announcement, the alert after a cancel answer and the failed-refresh warning, in this order. */
    notices,
    /** The failed-refresh warning is shown; the list's own refresh warning should stay hidden then. */
    refreshFailedShown: checkFailed,
    dialog,
  };
}
