import { useEffect, useId, useRef, type ReactNode } from 'react';
import styles from './ConfirmDialog.module.css';

interface ConfirmDialogProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** Colours the button as a warning. */
  isDestructive?: boolean;
  onConfirm(): void;
  onCancel(): void;
}

/** Asks before doing something. Open for as long as it is rendered. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  isDestructive,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const closeAnd = (action: () => void) => {
    // Closing gives the focus back to the button that opened the dialog.
    dialog.current?.close();
    action();
  };

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        closeAnd(onCancel);
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
      <div className={styles.actions}>
        <button type="button" autoFocus onClick={() => closeAnd(onCancel)}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.confirm}
          data-destructive={isDestructive}
          onClick={() => closeAnd(onConfirm)}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
