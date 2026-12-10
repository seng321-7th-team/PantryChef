import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { MenuItem, MenuItemUpdate } from '../../api/types';
import { Banner } from '../../components/Banner';
import {
  describeChangeFailure,
  editMenuItemValues,
  firstInvalidMenuItemField,
  toMenuItemUpdate,
  toRestoreBody,
  validateMenuItemForm,
  type ChangeFailure,
  type FormNotice,
  type MenuItemChangeKind,
  type MenuItemField,
  type MenuItemFieldErrors,
  type MenuItemFormValues,
} from './menuItemForm';

interface EditMenuItemDialogProps {
  /** The menu item as last loaded (`GET /menu-items`). */
  item: MenuItem;
  updateMenuItem: (menuItemId: string, input: MenuItemUpdate) => Promise<MenuItem>;
  archiveMenuItem: (menuItemId: string) => Promise<void>;
  /** Cancel or Escape. */
  onClose: () => void;
  /** A change was saved; the screen closes the dialog and loads the list again. */
  onChanged: (change: MenuItemChangeKind) => void;
  /** The list may differ from what is shown, so the screen loads it again. */
  onReload: () => void;
}

/**
 * Edit details of a menu item in http mode. There is no Figma frame for it; it follows Edit
 * ingredient (scr-04g, scr-04h, scr-04i): one native modal `<dialog>` with name, price, description
 * and status, Archive item and Restore item as actions of their own, and the Archive confirmation as
 * a second view of the same dialog. Save changes keeps the item's current `active` flag, so an
 * archived item stays archived; Archive item sends `DELETE`; Restore item sends the saved values with
 * `active: true`. While a request runs the fields are read-only, Cancel and Escape do nothing and
 * further clicks are ignored. Entered values stay after an error.
 */
export function EditMenuItemDialog({ item, updateMenuItem, archiveMenuItem, onClose, onChanged, onReload }: EditMenuItemDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pendingRef = useRef(false);
  const focusAfterRender = useRef<MenuItemField | 'save' | 'status' | 'confirm' | null>(null);
  const id = useId();

  const [values, setValues] = useState<MenuItemFormValues>(() => editMenuItemValues(item));
  const [errors, setErrors] = useState<MenuItemFieldErrors>({});
  const [notice, setNotice] = useState<FormNotice | null>(null);
  const [pending, setPending] = useState<MenuItemChangeKind | null>(null);
  const [confirming, setConfirming] = useState(false);
  const busy = pending !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    document.getElementById(`${id}-name`)?.focus();
  }, [id]);

  // Runs after every render: moves focus once the target is shown and editable again.
  useEffect(() => {
    const target = focusAfterRender.current;
    if (!target) return;
    focusAfterRender.current = null;
    document.getElementById(`${id}-${target}`)?.focus();
  });

  function change(field: MenuItemField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (current[field] === undefined) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function run(kind: MenuItemChangeKind, request: () => Promise<unknown>) {
    if (pendingRef.current) return;
    setNotice(null);
    pendingRef.current = true;
    setPending(kind);
    try {
      await request();
      pendingRef.current = false;
      setPending(null);
      onChanged(kind);
    } catch (error) {
      pendingRef.current = false;
      setPending(null);
      const failure: ChangeFailure = describeChangeFailure(error, kind);
      setConfirming(false);
      setErrors(failure.fields);
      setNotice(failure.notice ?? null);
      focusAfterRender.current = firstInvalidMenuItemField(failure.fields) ?? (kind === 'save' ? 'save' : 'status');
      if (failure.reload) onReload();
      // A browser may close a modal dialog on a repeated Escape even while the request runs.
      if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    }
  }

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    setNotice(null);
    const found = validateMenuItemForm(values);
    const invalid = firstInvalidMenuItemField(found);
    if (invalid) {
      setErrors(found);
      focusAfterRender.current = invalid;
      return;
    }
    setErrors({});
    void run('save', () => updateMenuItem(item.id, toMenuItemUpdate(values, item)));
  }

  function describedBy(field: MenuItemField) {
    return errors[field] !== undefined ? `${id}-${field}-error` : undefined;
  }

  function field(name: MenuItemField, label: string, inputMode?: 'decimal') {
    const message = errors[name];
    return (
      <div className="field">
        <label className="field__label" htmlFor={`${id}-${name}`}>
          {label}
        </label>
        <input
          id={`${id}-${name}`}
          className="field__input"
          type="text"
          autoComplete="off"
          {...(inputMode ? { inputMode } : {})}
          value={values[name]}
          readOnly={busy}
          aria-invalid={message !== undefined || undefined}
          aria-describedby={describedBy(name)}
          onChange={(event) => change(name, event.target.value)}
        />
        {message !== undefined ? (
          <p id={`${id}-${name}-error`} className="field__error">
            {message}
          </p>
        ) : null}
      </div>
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
            Archive {item.name}?
          </h2>
          <p id={`${id}-subtitle`} className="dialog__subtitle">
            {item.name} stays in order history and keeps its recipe versions. Waiters can no longer add it to new orders. You
            can restore it later.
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
              id={`${id}-confirm`}
              type="button"
              className="btn btn--outline-danger"
              aria-disabled={busy || undefined}
              onClick={() => void run('archive', () => archiveMenuItem(item.id))}
            >
              {pending === 'archive' ? 'Archiving…' : 'Archive'}
            </button>
          </div>
        </div>
      ) : (
        <form className="dialog__form" noValidate aria-busy={busy} onSubmit={handleSave}>
          <h2 id={`${id}-title`} className="dialog__title">
            Edit menu item: {item.name}
          </h2>
          <p id={`${id}-subtitle`} className="dialog__subtitle">
            Changes the name, price, description or status. The recipe changes with Edit recipe.
          </p>
          {banner}

          {field('name', 'Name')}
          {field('price', 'Price (TRY)', 'decimal')}
          {field('description', 'Description (optional)')}

          <div className="field">
            <span className="field__label">Status</span>
            <div className="dialog__status">
              <span className={`badge ${item.active ? 'badge--stock-ok' : 'badge--inactive'}`}>{item.active ? 'Active' : 'Archived'}</span>
              {item.active ? (
                <button
                  id={`${id}-status`}
                  type="button"
                  className="btn btn--outline-danger"
                  disabled={busy}
                  onClick={() => {
                    setNotice(null);
                    setConfirming(true);
                    focusAfterRender.current = 'confirm';
                  }}
                >
                  Archive item
                </button>
              ) : (
                <button
                  id={`${id}-status`}
                  type="button"
                  className="btn btn--outline"
                  aria-disabled={busy || undefined}
                  // Restore keeps the saved name, price and description; unsaved edits are not part of it.
                  onClick={() => void run('restore', () => updateMenuItem(item.id, toRestoreBody(item)))}
                >
                  {pending === 'restore' ? 'Restoring…' : 'Restore item'}
                </button>
              )}
            </div>
            <p className="field__hint">
              {item.active
                ? 'Archived items stay in order history but cannot be ordered. An item in a pending or preparing order cannot be archived.'
                : 'Archived: not offered for new orders. Save changes keeps it archived; Restore item makes it orderable again.'}
            </p>
          </div>

          <div className="dialog__actions">
            <button type="button" className="btn btn--outline-muted" disabled={busy} onClick={() => dialogRef.current?.close()}>
              Cancel
            </button>
            {/* aria-disabled keeps keyboard focus on the button while the request runs. */}
            <button id={`${id}-save`} type="submit" className="btn btn--primary" aria-disabled={busy || undefined}>
              {pending === 'save' ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
