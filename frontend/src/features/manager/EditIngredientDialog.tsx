import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { Ingredient, IngredientUpdate, InventoryItem, Unit } from '../../api/types';
import { Banner } from '../../components/Banner';
import {
  describeDeactivateFailure,
  describeEditFailure,
  editFormValues,
  toIngredientUpdate,
  UNIT_LOCKED_HINT,
  unitLocked,
  type EditFailure,
} from './ingredientEditForm';
import {
  firstInvalidField,
  UNITS,
  validateIngredientForm,
  type FormNotice,
  type IngredientField,
  type IngredientFieldErrors,
  type IngredientFormValidator,
  type IngredientFormValues,
} from './ingredientForm';

/** What changed, so the screen can announce it. */
export type IngredientChange = 'saved' | 'deactivated' | 'reactivated';

interface EditIngredientDialogProps {
  /** The stock row of the ingredient, as last loaded. */
  item: InventoryItem;
  updateIngredient: (ingredientId: string, input: IngredientUpdate) => Promise<Ingredient>;
  deactivateIngredient: (ingredientId: string) => Promise<Ingredient>;
  /** Cancel or Escape. */
  onClose: () => void;
  /** A change was saved; the screen closes the dialog and loads the stock levels again. */
  onChanged: (ingredient: Ingredient, change: IngredientChange) => void;
  /** The stock levels may differ from what is shown, so the screen loads them again. */
  onReload: () => void;
  /** Client-side checks; see `validateIngredientForm` (S3-05). */
  validate?: IngredientFormValidator;
}

type Pending = 'save' | 'deactivate' | 'reactivate' | null;

/**
 * scr-04g, scr-04h and scr-04i in http mode: Edit ingredient, with Deactivate and Reactivate as
 * actions of their own (not part of Save changes, as in the prototype). A native modal `<dialog>`,
 * mounted only while it is open; Deactivate first asks for confirmation in the same dialog. While a
 * request runs the fields are read-only, Cancel and Escape do nothing and further clicks are ignored.
 * Entered values stay after an error.
 */
export function EditIngredientDialog({
  item,
  updateIngredient,
  deactivateIngredient,
  onClose,
  onChanged,
  onReload,
  validate = validateIngredientForm,
}: EditIngredientDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const unitRef = useRef<HTMLSelectElement>(null);
  const thresholdRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const statusActionRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(false);
  const focusAfterRender = useRef<IngredientField | 'save' | 'status' | 'confirm' | null>(null);

  const [values, setValues] = useState<IngredientFormValues>(() => editFormValues(item));
  const [errors, setErrors] = useState<IngredientFieldErrors>({});
  const [notice, setNotice] = useState<FormNotice | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [confirming, setConfirming] = useState(false);

  const id = useId();
  const locked = unitLocked(item);
  const busy = pending !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    nameRef.current?.focus();
  }, []);

  // Runs after every render: moves focus once the target is shown and editable again.
  useEffect(() => {
    const target = focusAfterRender.current;
    if (!target) return;
    focusAfterRender.current = null;
    const refs = { name: nameRef, unit: unitRef, lowStockThreshold: thresholdRef, save: saveRef, status: statusActionRef, confirm: confirmRef };
    refs[target].current?.focus();
  });

  function change<K extends IngredientField>(field: K, value: IngredientFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (current[field] === undefined) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function run(kind: Exclude<Pending, null>, request: () => Promise<Ingredient>, describe: (error: unknown) => EditFailure) {
    if (pendingRef.current) return;
    setNotice(null);
    pendingRef.current = true;
    setPending(kind);
    try {
      const ingredient = await request();
      pendingRef.current = false;
      setPending(null);
      onChanged(ingredient, kind === 'save' ? 'saved' : kind === 'deactivate' ? 'deactivated' : 'reactivated');
    } catch (error) {
      pendingRef.current = false;
      setPending(null);
      const failure = describe(error);
      setConfirming(false);
      setErrors(failure.fields);
      setNotice(failure.notice ?? null);
      focusAfterRender.current = firstInvalidField(failure.fields) ?? (kind === 'save' ? 'save' : 'status');
      if (failure.reload) onReload();
      // A browser may close a modal dialog on a repeated Escape even while the request runs.
      if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    }
  }

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    setNotice(null);
    const built = toIngredientUpdate(values, item.ingredientActive);
    const found: IngredientFieldErrors = { ...(built.ok ? {} : built.errors), ...validate(values) };
    const invalid = firstInvalidField(found);
    if (invalid || !built.ok) {
      setErrors(found);
      focusAfterRender.current = invalid ?? 'lowStockThreshold';
      return;
    }
    setErrors({});
    void run('save', () => updateIngredient(item.ingredientId, built.body), describeEditFailure);
  }

  function reactivate() {
    // Reactivate keeps the saved name, unit and threshold; unsaved edits are not part of it.
    const body: IngredientUpdate = { name: item.ingredientName, unit: item.unit, lowStockThreshold: item.lowStockThreshold, active: true };
    void run('reactivate', () => updateIngredient(item.ingredientId, body), describeEditFailure);
  }

  function describedBy(field: IngredientField, hint: boolean) {
    const ids = [hint ? `${id}-${field}-hint` : null, errors[field] !== undefined ? `${id}-${field}-error` : null].filter(Boolean);
    return ids.length > 0 ? ids.join(' ') : undefined;
  }

  function fieldError(field: IngredientField) {
    const message = errors[field];
    return message === undefined ? null : (
      <p id={`${id}-${field}-error`} className="field__error">
        {message}
      </p>
    );
  }

  const banner = notice ? <Banner role="alert" title={notice.title} detail={notice.detail} code={notice.code} /> : null;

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
      {confirming ? (
        <div className="dialog__form" aria-busy={busy}>
          <h2 id={`${id}-title`} className="dialog__title">
            Deactivate {item.ingredientName}?
          </h2>
          <p id={`${id}-subtitle`} className="dialog__subtitle">
            {item.ingredientName} stays in history, stock records and existing pending orders. It can no longer be used in
            new recipes, menu items that use it are closed to new orders, and it stops raising low-stock alerts. You can
            reactivate it later.
          </p>
          {banner}
          <div className="dialog__actions">
            <button
              type="button"
              className="btn btn--outline-muted"
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                focusAfterRender.current = 'status';
              }}
            >
              Cancel
            </button>
            <button
              ref={confirmRef}
              type="button"
              className="btn btn--outline-danger"
              aria-disabled={busy || undefined}
              onClick={() => void run('deactivate', () => deactivateIngredient(item.ingredientId), describeDeactivateFailure)}
            >
              {pending === 'deactivate' ? 'Deactivating…' : 'Deactivate'}
            </button>
          </div>
        </div>
      ) : (
        <form className="dialog__form" noValidate aria-busy={busy} onSubmit={handleSave}>
          <h2 id={`${id}-title`} className="dialog__title">
            Edit ingredient: {item.ingredientName}
          </h2>
          <p id={`${id}-subtitle`} className="dialog__subtitle">
            Changes the name, unit, low-stock threshold or active status
          </p>
          {banner}

          <div className="field">
            <label className="field__label" htmlFor={`${id}-name`}>
              Name
            </label>
            <input
              ref={nameRef}
              id={`${id}-name`}
              className="field__input"
              type="text"
              autoComplete="off"
              value={values.name}
              readOnly={busy}
              aria-invalid={errors.name !== undefined || undefined}
              aria-describedby={describedBy('name', false)}
              onChange={(event) => change('name', event.target.value)}
            />
            {fieldError('name')}
          </div>

          <div className="field">
            <label className="field__label" htmlFor={`${id}-unit`}>
              Unit
            </label>
            <select
              ref={unitRef}
              id={`${id}-unit`}
              className="field__input"
              value={values.unit}
              disabled={busy || locked}
              aria-invalid={errors.unit !== undefined || undefined}
              aria-describedby={describedBy('unit', locked)}
              onChange={(event) => change('unit', event.target.value as Unit)}
            >
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
            {locked ? (
              <p id={`${id}-unit-hint`} className="field__hint">
                {UNIT_LOCKED_HINT}
              </p>
            ) : null}
            {fieldError('unit')}
          </div>

          <div className="field">
            <label className="field__label" htmlFor={`${id}-lowStockThreshold`}>
              Low-stock threshold ({values.unit})
            </label>
            <input
              ref={thresholdRef}
              id={`${id}-lowStockThreshold`}
              className="field__input"
              type="number"
              inputMode="decimal"
              value={values.lowStockThreshold}
              readOnly={busy}
              aria-invalid={errors.lowStockThreshold !== undefined || undefined}
              aria-describedby={describedBy('lowStockThreshold', true)}
              onChange={(event) => change('lowStockThreshold', event.target.value)}
            />
            <p id={`${id}-lowStockThreshold-hint`} className="field__hint">
              Stock on hand changes only through an adjustment.
            </p>
            {fieldError('lowStockThreshold')}
          </div>

          <div className="field">
            <span className="field__label" id={`${id}-status`}>
              Status
            </span>
            <div className="dialog__status">
              <span className={`badge ${item.ingredientActive ? 'badge--stock-ok' : 'badge--inactive'}`}>
                {item.ingredientActive ? 'Active' : 'Inactive'}
              </span>
              {item.ingredientActive ? (
                <button
                  ref={statusActionRef}
                  type="button"
                  className="btn btn--outline-danger"
                  disabled={busy}
                  onClick={() => {
                    setNotice(null);
                    setConfirming(true);
                    focusAfterRender.current = 'confirm';
                  }}
                >
                  Deactivate ingredient
                </button>
              ) : (
                <button ref={statusActionRef} type="button" className="btn btn--outline" aria-disabled={busy || undefined} onClick={reactivate}>
                  {pending === 'reactivate' ? 'Reactivating…' : 'Reactivate ingredient'}
                </button>
              )}
            </div>
            <p className="field__hint">
              {item.ingredientActive
                ? 'Inactive ingredients stay in history and stock records but cannot be used in new recipes. Menu items that use one are closed to new orders.'
                : 'Inactive: not used in new recipes; menu items using it show 0 portions. Stock stays visible and can still be adjusted. No low-stock alerts.'}
            </p>
          </div>

          <div className="dialog__actions">
            <button type="button" className="btn btn--outline-muted" disabled={busy} onClick={() => dialogRef.current?.close()}>
              Cancel
            </button>
            {/* aria-disabled keeps keyboard focus on the button while the request runs. */}
            <button ref={saveRef} type="submit" className="btn btn--primary" aria-disabled={busy || undefined}>
              {pending === 'save' ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
