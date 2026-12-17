import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { User, UserUpdate } from '../../api/types';
import type { UsersService } from '../../api/usersService';
import { Banner } from '../../components/Banner';
import { describeLoadError } from './loadErrors';
import { buildStaffUpdate, staffFormValues, type StaffFormValues } from './staffForm';
import { describeStaffFailure, ROLE_LABELS, STAFF_TEXT, type StaffNotice } from './staffMessages';
import { useLoadedPage } from './useLoadedPage';

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' });

interface StaffAccountDialogProps {
  /** The row the dialog was opened from; names the account until it has been read. */
  row: User;
  service: UsersService;
  /** The signed-in manager: their own account can't be deactivated. */
  currentUserId: string;
  onClose: () => void;
  /** The change was saved; the dialog closes. */
  onSaved: (message: string) => void;
  /** The list may be out of date. */
  onReload: () => void;
}

/**
 * One staff account (`GET /users/{userId}`) with its two changes (`PUT /users/{userId}`): the
 * late-cancel permission of a waiter (scr-08a: the toggle shows Save and Cancel while it differs
 * from the saved value) and activating or deactivating the account, the latter after a
 * confirmation. Actions are offered only for the account as just read. While a request runs,
 * Cancel and Escape do nothing and further clicks are ignored.
 */
export function StaffAccountDialog({ row, service, currentUserId, onClose, onSaved, onReload }: StaffAccountDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pendingRef = useRef(false);
  const toggleRef = useRef<HTMLInputElement>(null);
  const id = useId();

  const load = useCallback((signal: AbortSignal) => service.getUser(row.id, { signal }), [service, row.id]);
  const account = useLoadedPage(load);
  const user = account.data;
  const loadError = account.error === null ? null : describeLoadError(account.error, 'the account');

  const [draft, setDraft] = useState<boolean | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<StaffNotice | null>(null);
  const [permissionError, setPermissionError] = useState<string>();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // The toggle is enabled again only after the request has ended.
  useEffect(() => {
    if (permissionError) toggleRef.current?.focus();
  }, [permissionError]);

  const lateCancel = user?.permissions.includes('ORDER_LATE_CANCEL') ?? false;
  const unsaved = draft !== null && draft !== lateCancel;
  const own = row.id === currentUserId;
  const name = (user ?? row).fullName;
  // Not while the account is being read again: a change is made against what is shown.
  const locked = pending || account.loading;

  function clearFeedback() {
    setNotice(null);
    setPermissionError(undefined);
  }

  /** Applies the S4-03 rules to the wanted values and sends only what differs from the account. */
  async function save(target: User, changes: Partial<StaffFormValues>, message: string) {
    if (pendingRef.current) return;
    // The screen is offered to managers only; the server checks the role again.
    const built = buildStaffUpdate({ id: currentUserId, role: 'MANAGER' }, target, { ...staffFormValues(target), ...changes });
    if (!built.ok) {
      setConfirming(false);
      const detail = Object.values(built.errors).join(' ');
      if (detail) setNotice({ title: 'Nothing was changed.', detail });
      return;
    }
    const update: UserUpdate = built.body;
    pendingRef.current = true;
    setPending(true);
    clearFeedback();
    try {
      await service.updateUser(target.id, update);
      pendingRef.current = false;
      onSaved(message);
    } catch (error) {
      pendingRef.current = false;
      setPending(false);
      setConfirming(false);
      const failure = describeStaffFailure(error, target, update);
      setNotice(failure.notice);
      setPermissionError(failure.permissionError);
      if (failure.reread) {
        setDraft(null);
        account.retry();
        onReload();
      }
      // A browser may close a modal dialog on a repeated Escape even while the request runs.
      if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        if (pendingRef.current) event.preventDefault();
      }}
      onClose={() => {
        if (!pendingRef.current) onClose();
      }}
    >
      <div className="dialog__form" aria-busy={pending || account.loading}>
        <h2 id={`${id}-title`} className="dialog__title">
          {confirming ? `Deactivate ${name}?` : name}
        </h2>
        <p className="dialog__subtitle">
          {(user ?? row).username} · {ROLE_LABELS[(user ?? row).role]}
          {user ? ` · created ${dateFormat.format(new Date(user.createdAt))}` : ''}
        </p>

        {notice ? <Banner role="alert" title={notice.title} detail={notice.detail} code={notice.code} /> : null}
        {loadError ? (
          <Banner role="alert" title={loadError.title} detail={loadError.detail} code={loadError.code}>
            {loadError.retry ? (
              <button type="button" className="btn btn--outline-muted" onClick={account.retry}>
                Retry
              </button>
            ) : null}
          </Banner>
        ) : null}
        {!user && !loadError ? <p className="muted">Loading the account…</p> : null}

        {user && confirming ? <p>{STAFF_TEXT.deactivateConfirm(user.fullName)}</p> : null}

        {user && !confirming ? (
          <>
            {user.role === 'WAITER' ? (
              <div className="field">
                <label className="toggle">
                  <input
                    ref={toggleRef}
                    type="checkbox"
                    role="switch"
                    checked={draft ?? lateCancel}
                    disabled={locked}
                    aria-describedby={permissionError ? `${id}-late-error ${id}-late-hint` : `${id}-late-hint`}
                    aria-invalid={permissionError ? true : undefined}
                    onChange={(event) => {
                      clearFeedback();
                      setDraft(event.target.checked);
                    }}
                  />
                  <span className="toggle__track" aria-hidden="true" />
                  <span className="toggle__label">{STAFF_TEXT.lateCancelLabel}</span>
                </label>
                <p id={`${id}-late-hint`} className="field__hint">
                  {STAFF_TEXT.lateCancelHint}
                </p>
                {permissionError ? (
                  <p id={`${id}-late-error`} className="field__error">
                    {permissionError}
                  </p>
                ) : null}
                {unsaved ? (
                  <div className="dialog__status dialog__status--unsaved" role="status">
                    <span>{STAFF_TEXT.unsaved}</span>
                    <span>
                      <button type="button" className="btn btn--outline-muted" disabled={pending} onClick={() => {
                        clearFeedback();
                        setDraft(null);
                      }}>
                        Undo
                      </button>{' '}
                      <button
                        type="button"
                        className="btn btn--primary"
                        aria-disabled={locked || undefined}
                        onClick={() => {
                          if (!locked) void save(user, { allowLateCancel: draft ?? lateCancel }, STAFF_TEXT.saved(user.fullName));
                        }}
                      >
                        {pending ? 'Saving…' : 'Save'}
                      </button>
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
            {user.role === 'MANAGER' ? <p className="muted">{STAFF_TEXT.managerLateCancel}</p> : null}

            <div className="field">
              <span className="field__label">Account</span>
              <div className="dialog__status">
                <span className={`badge ${user.active ? 'badge--stock-ok' : 'badge--inactive'}`}>{user.active ? 'Active' : 'Inactive'}</span>
                {user.active ? (
                  <button
                    type="button"
                    className="btn btn--outline-danger"
                    disabled={locked || own}
                    aria-describedby={own ? `${id}-own` : undefined}
                    onClick={() => {
                      clearFeedback();
                      setDraft(null);
                      setConfirming(true);
                    }}
                  >
                    Deactivate account
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn--outline"
                    aria-disabled={locked || undefined}
                    onClick={() => {
                      if (!locked) void save(user, { active: true }, STAFF_TEXT.reactivated(user.fullName));
                    }}
                  >
                    Activate account
                  </button>
                )}
              </div>
              {own ? (
                <p id={`${id}-own`} className="field__hint">
                  {STAFF_TEXT.ownAccount}
                </p>
              ) : null}
            </div>
          </>
        ) : null}

        <div className="dialog__actions">
          {user && confirming ? (
            <>
              <button type="button" className="btn btn--outline-muted" disabled={pending} onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--outline-danger"
                aria-disabled={locked || undefined}
                onClick={() => {
                  if (!locked) void save(user, { active: false }, STAFF_TEXT.deactivated(user.fullName));
                }}
              >
                {pending ? 'Deactivating…' : 'Deactivate'}
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--outline-muted" disabled={pending} onClick={() => dialogRef.current?.close()}>
              Close
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
