import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { OrdersService } from '../../api/ordersService';
import type { Order } from '../../api/types';
import { Banner } from '../../components/Banner';
import {
  attemptFor,
  describeCancelFailure,
  reasonProblem,
  toCancelUpdate,
  type CancelAttempt,
  type CancelKind,
  type CancelNotice,
} from './cancelOrder';

const STATUS_TEXT: Record<string, string> = { PENDING: 'Pending', PREPARING: 'Preparing', READY: 'Ready' };

interface CancelOrderDialogProps {
  /** The order as the list shows it now; the panel passes the refreshed row while the dialog is open. */
  order: Order;
  /** From the order's current status: `normal` for Pending, `late` for Preparing or Ready. */
  kind: CancelKind;
  /** The user may cancel Preparing and Ready orders (`ORDER_LATE_CANCEL`). */
  canLateCancel: boolean;
  service: Pick<OrdersService, 'updateOrderStatus'>;
  createKey: () => string;
  /** Keep order or Escape. */
  onClose: () => void;
  /** The order was cancelled; the panel closes the dialog and reads the list again. */
  onCancelled: (order: Order) => void;
  /** The dialog closes and the panel shows this message. */
  onPanelAlert: (alert: CancelNotice) => void;
  /**
   * Read the list again (the order may have changed). `unconfirmed`: the answer was unclear, so the
   * cancellation may have been recorded and the panel offers no new one until the list is refreshed.
   */
  onRefresh: (unconfirmed: boolean) => void;
}

/**
 * scr-02d (Pending: "Cancel order #N?", reason optional) and scr-05f (Preparing or Ready: "Late
 * cancellation", reason required). A native modal `<dialog>`, mounted only while it is open. The
 * request is sent only from Cancel order, once per click; while it runs the reason is read-only,
 * Keep order and Escape do nothing and further clicks are ignored. After an unclear answer the
 * button becomes Retry and sends the same body with the same key; a changed reason gets a new key.
 * From then on the close button says Close, not Keep order: closing can't undo a cancellation that
 * may have been recorded.
 *
 * The cancel flow follows the order: if the list shows it Preparing or Ready while the dialog is
 * open, or the server answers `422 CANCELLATION_REASON_REQUIRED`, the dialog becomes a late
 * cancellation (reason required, consumed stock not restored). A user without
 * `ORDER_LATE_CANCEL` then gets no Cancel order button and is asked to contact a manager.
 */
export function CancelOrderDialog({
  order,
  kind: listKind,
  canLateCancel,
  service,
  createKey,
  onClose,
  onCancelled,
  onPanelAlert,
  onRefresh,
}: CancelOrderDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(false);
  const attemptRef = useRef<CancelAttempt | null>(null);
  const focusAfterRender = useRef<'reason' | 'submit' | null>(null);

  const [openedAs] = useState<CancelKind>(listKind);
  /** The server answered `422 CANCELLATION_REASON_REQUIRED`: the kitchen started the order. */
  const [serverSaidLate, setServerSaidLate] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<CancelNotice | null>(null);
  const [pending, setPending] = useState(false);
  const [unclear, setUnclear] = useState(false);
  /** An answer was unclear at least once: the cancellation may have been recorded. */
  const [mayBeRecorded, setMayBeRecorded] = useState(false);
  const id = useId();
  const kind: CancelKind = serverSaidLate || listKind === 'late' ? 'late' : 'normal';
  const late = kind === 'late';
  const startedMeanwhile = late && openedAs === 'normal';
  // The server already accepted a late cancellation by this user (422, not 403), so only the list's view needs the permission.
  const blocked = late && !canLateCancel && !serverSaidLate;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    reasonRef.current?.focus();
  }, []);

  useEffect(() => {
    const target = focusAfterRender.current;
    if (!target) return;
    focusAfterRender.current = null;
    (target === 'reason' ? reasonRef : submitRef).current?.focus();
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || blocked) return;
    setNotice(null);
    const problem = reasonProblem(reason, kind);
    if (problem !== undefined) {
      setReasonError(problem);
      focusAfterRender.current = 'reason';
      return;
    }
    setReasonError(undefined);
    const update = toCancelUpdate(reason);
    const attempt = attemptFor(attemptRef.current, order.id, update, createKey);
    attemptRef.current = attempt;
    pendingRef.current = true;
    setPending(true);
    try {
      const cancelled = await service.updateOrderStatus(order.id, update, attempt.key);
      pendingRef.current = false;
      setPending(false);
      onCancelled(cancelled);
    } catch (error) {
      pendingRef.current = false;
      setPending(false);
      const failure = describeCancelFailure(error, order);
      if (failure.dropKey) attemptRef.current = null;
      if (failure.unclear) setMayBeRecorded(true);
      if (failure.refresh) onRefresh(failure.unclear);
      if (failure.panelAlert) {
        onPanelAlert(failure.panelAlert);
        return;
      }
      if (failure.becameLate) setServerSaidLate(true);
      setUnclear(failure.unclear);
      setNotice(failure.notice ?? null);
      setReasonError(failure.reasonError);
      focusAfterRender.current = failure.reasonError !== undefined ? 'reason' : 'submit';
      // A browser may close a modal dialog on a repeated Escape even while the request runs.
      if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    }
  }

  const items = order.items.map((line) => `${line.quantity}× ${line.menuItemName}`).join(', ');
  const describedBy = [`${id}-hint`, reasonError !== undefined ? `${id}-error` : null].filter(Boolean).join(' ');

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-subtitle`}
      onCancel={(event) => {
        if (pendingRef.current) event.preventDefault();
      }}
      onClose={() => {
        if (!pendingRef.current) onClose();
      }}
    >
      <form className="dialog__form" noValidate aria-busy={pending} onSubmit={(event) => void handleSubmit(event)}>
        <h2 id={`${id}-title`} className="dialog__title">
          {late ? `Late cancellation: order #${order.orderNumber}` : `Cancel order #${order.orderNumber}?`}
        </h2>
        <p id={`${id}-subtitle`} className="dialog__subtitle">
          Current status: {late && order.status === 'PENDING' ? 'started by the kitchen' : (STATUS_TEXT[order.status] ?? order.status)} · {items}
        </p>

        {startedMeanwhile && !serverSaidLate ? (
          <Banner
            role="status"
            title="The kitchen has started this order."
            detail={
              blocked
                ? 'You can no longer cancel it. Ask a manager to cancel it.'
                : 'It is a late cancellation now: a reason is required (3–500 characters).'
            }
          />
        ) : null}

        {late ? (
          <Banner
            role="status"
            title="Consumed ingredients will not be returned to stock."
            detail='If a correction is needed, record a separate inventory adjustment with the reason "Late cancellation correction".'
          />
        ) : (
          <div className="send-result send-result--sent">
            <strong>Reserved ingredients will be released.</strong>
            <span>Physical stock is unchanged: nothing was deducted yet.</span>
          </div>
        )}
        {notice ? <Banner role="alert" title={notice.title} detail={notice.detail} code={notice.code} /> : null}

        <div className="field field--centered">
          <label className="field__label" htmlFor={`${id}-reason`}>
            {late ? 'Reason (required, 3–500 characters)' : 'Reason (optional)'}
          </label>
          <textarea
            ref={reasonRef}
            id={`${id}-reason`}
            className="field__input"
            rows={3}
            value={reason}
            readOnly={pending}
            aria-invalid={reasonError !== undefined || undefined}
            aria-describedby={describedBy}
            onChange={(event) => {
              setReason(event.target.value);
              setReasonError(undefined);
            }}
          />
          <p id={`${id}-hint`} className="field__hint">
            Saved with your name and the time.
          </p>
          {reasonError !== undefined ? (
            <p id={`${id}-error`} className="field__error">
              {reasonError}
            </p>
          ) : null}
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn btn--outline-muted" disabled={pending} onClick={() => dialogRef.current?.close()}>
            {mayBeRecorded || blocked ? 'Close' : 'Keep order'}
          </button>
          {blocked && !pending ? null : (
            // aria-disabled keeps keyboard focus on the button while the request runs.
            <button ref={submitRef} type="submit" className="btn btn--outline-danger" aria-disabled={pending || undefined}>
              {pending ? 'Cancelling…' : unclear ? 'Retry' : 'Cancel order'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
