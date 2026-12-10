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
  order: Order;
  /** `normal` for a Pending order, `late` for a Preparing or Ready one. */
  kind: CancelKind;
  service: Pick<OrdersService, 'updateOrderStatus'>;
  createKey: () => string;
  /** Keep order or Escape. */
  onClose: () => void;
  /** The order was cancelled; the panel closes the dialog and reads the list again. */
  onCancelled: (order: Order) => void;
  /** The dialog closes and the panel shows this message. */
  onPanelAlert: (alert: CancelNotice) => void;
  /** Read the list again (the order may have changed). */
  onRefresh: () => void;
}

/**
 * scr-02d (Pending: "Cancel order #N?", reason optional) and scr-05f (Preparing or Ready: "Late
 * cancellation", reason required). A native modal `<dialog>`, mounted only while it is open. The
 * request is sent only from Cancel order, once per click; while it runs the reason is read-only,
 * Keep order and Escape do nothing and further clicks are ignored. After an unclear answer the
 * button becomes Retry and sends the same body with the same key; a changed reason gets a new key.
 */
export function CancelOrderDialog({ order, kind: initialKind, service, createKey, onClose, onCancelled, onPanelAlert, onRefresh }: CancelOrderDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(false);
  const attemptRef = useRef<CancelAttempt | null>(null);
  const focusAfterRender = useRef<'reason' | 'submit' | null>(null);

  const [kind, setKind] = useState<CancelKind>(initialKind);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<CancelNotice | null>(null);
  const [pending, setPending] = useState(false);
  const [unclear, setUnclear] = useState(false);
  const id = useId();
  const late = kind === 'late';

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
    if (pendingRef.current) return;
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
      if (failure.refresh) onRefresh();
      if (failure.panelAlert) {
        onPanelAlert(failure.panelAlert);
        return;
      }
      if (failure.becameLate) setKind('late');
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
          Current status: {STATUS_TEXT[order.status] ?? order.status} · {items}
        </p>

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

        <div className="field">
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
            Keep order
          </button>
          {/* aria-disabled keeps keyboard focus on the button while the request runs. */}
          <button ref={submitRef} type="submit" className="btn btn--outline-danger" aria-disabled={pending || undefined}>
            {pending ? 'Cancelling…' : unclear ? 'Retry' : 'Cancel order'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
