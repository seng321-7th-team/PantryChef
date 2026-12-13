import { useEffect, useId, useRef } from 'react';

interface SignOutWarningDialogProps {
  /** Stay, Escape: the dialog closes and nothing changes. */
  onStay: () => void;
  /** Sign out anyway: the caller deletes the order and signs out. */
  onSignOut: () => void;
}

/**
 * Asked before a manual sign-out while an order is being sent or its result is unclear (#156
 * retention policy). A native modal `<dialog>` like the other dialogs, mounted only while it is
 * open: the page behind it is inert, focus starts on Stay, and Escape counts as Stay.
 */
export function SignOutWarningDialog({ onStay, onSignOut }: SignOutWarningDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stayRef = useRef<HTMLButtonElement>(null);
  // Set when Sign out anyway closes the dialog, so the close event doesn't count as Stay.
  const signingOut = useRef(false);
  const id = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    stayRef.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-detail`}
      onClose={() => {
        if (!signingOut.current) onStay();
      }}
    >
      <div className="dialog__form">
        <h2 id={`${id}-title`} className="dialog__title">
          Sign out with an unconfirmed order?
        </h2>
        <p id={`${id}-detail`} className="dialog__subtitle">
          Your last order isn't confirmed. It may already have reached the kitchen. If you sign out, the order is removed
          from this device and Retry is lost.
        </p>
        <div className="dialog__actions">
          <button ref={stayRef} type="button" className="btn btn--primary" onClick={() => dialogRef.current?.close()}>
            Stay
          </button>
          <button
            type="button"
            className="btn btn--outline-danger"
            onClick={() => {
              signingOut.current = true;
              dialogRef.current?.close();
              onSignOut();
            }}
          >
            Sign out anyway
          </button>
        </div>
      </div>
    </dialog>
  );
}
