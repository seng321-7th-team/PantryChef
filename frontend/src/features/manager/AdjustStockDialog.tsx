import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { InventoryItem, StockAdjustmentInput, StockMovement } from '../../api/types';
import { Banner } from '../../components/Banner';
import {
  ADJUSTMENT_REASONS,
  describeAdjustmentFailure,
  emptyAdjustmentForm,
  firstInvalidAdjustmentField,
  NOTE_MAX_LENGTH,
  toAdjustmentInput,
  validateAdjustmentForm,
  type AdjustmentField,
  type AdjustmentFieldErrors,
  type AdjustmentFormValidator,
  type AdjustmentFormValues,
} from './adjustmentForm';
import type { FormNotice } from './ingredientForm';

type AdjustStock = (input: StockAdjustmentInput) => Promise<StockMovement>;

interface AdjustStockDialogProps {
  /** The stock row the form adjusts; its numbers are shown under the title. */
  item: InventoryItem;
  adjustStock: AdjustStock;
  /** Called when the dialog closes (Cancel or Escape). */
  onClose: () => void;
  /** Called with the recorded movement. The screen closes the dialog and loads the stock again. */
  onAdjusted: (movement: StockMovement) => void;
  /** Called when the stock may differ from what is shown, so the screen loads it again. */
  onReload: () => void;
  /** Client-side checks; see `validateAdjustmentForm` (S3-05). */
  validate?: AdjustmentFormValidator;
}

const numberFormat = new Intl.NumberFormat('en-US', { useGrouping: false });

/**
 * scr-04b / scr-04c: Adjust stock in http mode. A native modal `<dialog>`, mounted only while it is
 * open: Escape closes it, the page behind it is inert and focus starts in the quantity. While the
 * request runs the fields are read-only, Cancel and Escape do nothing and a second submit is
 * ignored. Entered values stay after an error.
 */
export function AdjustStockDialog({
  item,
  adjustStock,
  onClose,
  onAdjusted,
  onReload,
  validate = validateAdjustmentForm,
}: AdjustStockDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const quantityRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLSelectElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(false);
  const focusAfterRender = useRef<AdjustmentField | 'submit' | null>(null);

  const [values, setValues] = useState<AdjustmentFormValues>(() => emptyAdjustmentForm(item.ingredientId));
  const [errors, setErrors] = useState<AdjustmentFieldErrors>({});
  const [notice, setNotice] = useState<FormNotice | null>(null);
  const [pending, setPending] = useState(false);

  const id = useId();
  const fieldId = (field: AdjustmentField) => `${id}-${field}`;
  const errorId = (field: AdjustmentField) => `${id}-${field}-error`;
  const hintId = (field: AdjustmentField) => `${id}-${field}-hint`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      quantityRef.current?.focus();
    }
  }, []);

  // Runs after every render: moves focus once the fields are editable again after a request.
  useEffect(() => {
    const target = focusAfterRender.current;
    if (!target) return;
    focusAfterRender.current = null;
    const element = {
      ingredientId: submitRef,
      quantity: quantityRef,
      reason: reasonRef,
      note: noteRef,
      submit: submitRef,
    }[target].current;
    element?.focus();
  });

  function change<K extends AdjustmentField>(field: K, value: AdjustmentFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      // A reason change can make the quantity valid again (INITIAL_STOCK must be positive).
      const stale = field === 'reason' ? ['reason', 'quantity'] : [field];
      if (stale.every((name) => current[name as AdjustmentField] === undefined)) return current;
      const next = { ...current };
      for (const name of stale) delete next[name as AdjustmentField];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    setNotice(null);

    const found = validate(values);
    const input = toAdjustmentInput(values);
    const invalid = firstInvalidAdjustmentField(found);
    if (invalid || !input) {
      setErrors(found);
      focusAfterRender.current = invalid ?? 'quantity';
      return;
    }

    setErrors({});
    pendingRef.current = true;
    setPending(true);
    try {
      const movement = await adjustStock(input);
      pendingRef.current = false;
      setPending(false);
      onAdjusted(movement);
    } catch (error) {
      pendingRef.current = false;
      setPending(false);
      const failure = describeAdjustmentFailure(error);
      setErrors(failure.fields);
      setNotice(failure.notice ?? null);
      focusAfterRender.current = firstInvalidAdjustmentField(failure.fields) ?? 'submit';
      if (failure.reload) onReload();
      // A browser may close a modal dialog on a repeated Escape even while the request runs.
      if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    }
  }

  function describedBy(field: AdjustmentField, hint: boolean) {
    const ids = [hint ? hintId(field) : null, errors[field] !== undefined ? errorId(field) : null].filter(Boolean);
    return ids.length > 0 ? ids.join(' ') : undefined;
  }

  function fieldError(field: AdjustmentField) {
    const message = errors[field];
    return message === undefined ? null : (
      <p id={errorId(field)} className="field__error">
        {message}
      </p>
    );
  }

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
          Adjust stock: {item.ingredientName}
        </h2>
        <p id={`${id}-subtitle`} className="dialog__subtitle">
          On hand {numberFormat.format(item.onHand)} {item.unit} · reserved {numberFormat.format(item.reserved)} {item.unit}
          {item.ingredientActive ? '' : ' · inactive ingredient'}
        </p>

        {notice ? <Banner role="alert" title={notice.title} detail={notice.detail} code={notice.code} /> : null}
        {errors.ingredientId !== undefined ? (
          <p id={errorId('ingredientId')} className="field__error" role="alert">
            {errors.ingredientId}
          </p>
        ) : null}

        <div className="field">
          <label className="field__label" htmlFor={fieldId('quantity')}>
            Change in on-hand quantity ({item.unit})
          </label>
          {/* Text, not number: a number input drops "+5000", and some mobile keypads have no minus. */}
          <input
            ref={quantityRef}
            id={fieldId('quantity')}
            className="field__input"
            type="text"
            autoComplete="off"
            value={values.quantity}
            readOnly={pending}
            aria-invalid={errors.quantity !== undefined || undefined}
            aria-describedby={describedBy('quantity', true)}
            onChange={(event) => change('quantity', event.target.value)}
          />
          <p id={hintId('quantity')} className="field__hint">
            Positive adds stock, negative removes it. For example +5000 or -250.
          </p>
          {fieldError('quantity')}
        </div>

        <div className="field">
          <label className="field__label" htmlFor={fieldId('reason')}>
            Reason (required)
          </label>
          <select
            ref={reasonRef}
            id={fieldId('reason')}
            className="field__input"
            value={values.reason}
            disabled={pending}
            aria-invalid={errors.reason !== undefined || undefined}
            aria-describedby={describedBy('reason', true)}
            onChange={(event) => change('reason', event.target.value as AdjustmentFormValues['reason'])}
          >
            <option value="">Select a reason</option>
            {ADJUSTMENT_REASONS.map((reason) => (
              <option key={reason.value} value={reason.value}>
                {reason.label}
              </option>
            ))}
          </select>
          <p id={hintId('reason')} className="field__hint">
            Opening stock is recorded once per ingredient.
          </p>
          {fieldError('reason')}
        </div>

        <div className="field">
          <label className="field__label" htmlFor={fieldId('note')}>
            Note (optional)
          </label>
          <textarea
            ref={noteRef}
            id={fieldId('note')}
            className="field__input"
            rows={2}
            value={values.note}
            readOnly={pending}
            aria-invalid={errors.note !== undefined || undefined}
            aria-describedby={describedBy('note', true)}
            onChange={(event) => change('note', event.target.value)}
          />
          <p id={hintId('note')} className="field__hint">
            Up to {NOTE_MAX_LENGTH} characters. Saved with your name and the time.
          </p>
          {fieldError('note')}
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn btn--outline-muted" disabled={pending} onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          {/* aria-disabled keeps keyboard focus on the button while the request runs. */}
          <button ref={submitRef} type="submit" className="btn btn--primary" aria-disabled={pending || undefined}>
            {pending ? 'Saving…' : 'Save adjustment'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
