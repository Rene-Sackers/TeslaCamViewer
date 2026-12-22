import type { ReactNode } from 'react';
import styles from './Toast.module.css';

interface ToastProps {
  children: ReactNode;
  actionLabel: string;
  onAction(): void;
}

/** Message in the corner with a single button. Belongs in a `ToastArea`. */
export function Toast({ children, actionLabel, onAction }: ToastProps) {
  return (
    <div className={styles.toast} role="status">
      <span>{children}</span>
      <button type="button" onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  );
}

export function ToastArea({ children }: { children: ReactNode }) {
  return <div className={styles.area}>{children}</div>;
}
