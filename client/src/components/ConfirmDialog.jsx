import { useEffect, useRef } from 'react';
import Button from './Button.jsx';

// A confirmation box built on the browser's own <dialog>. showModal() gives
// for free what a hand-made modal needs code for: focus stays inside, the
// page behind can't be clicked, Escape closes it, and screen readers
// announce it as a dialog.
export default function ConfirmDialog({ open, title, message, confirmLabel, busyLabel, isBusy, onConfirm, onCancel }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Escape fires "cancel". React state decides whether the dialog is open,
  // so stop the browser closing it alone and let the parent decide.
  function handleCancel(event) {
    event.preventDefault();
    if (!isBusy) onCancel();
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={handleCancel}
      aria-labelledby="confirm-dialog-title"
      className="m-auto w-[calc(100%-48px)] max-w-[440px] rounded-xl border border-border bg-surface p-6 text-text backdrop:bg-bg/80"
    >
      <h2 id="confirm-dialog-title" className="text-[16px] font-semibold">
        {title}
      </h2>
      <p className="mt-2 text-text-muted">{message}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        {/* autoFocus on Cancel: Enter straight after opening must not delete. */}
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={isBusy} autoFocus>
          Cancel
        </Button>
        <Button variant="danger" size="sm" onClick={onConfirm} disabled={isBusy}>
          {isBusy ? busyLabel : confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
