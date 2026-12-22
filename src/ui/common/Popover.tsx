import type { ReactNode, Ref } from 'react';
import styles from './Popover.module.css';

interface PopoverProps {
  ref?: Ref<HTMLDivElement>;
  /** The `popoverTarget` of the button that opens it. */
  id: string;
  label: string;
  children: ReactNode;
}

/** Panel below a button. The browser closes it on Escape and on a click outside. */
export function Popover({ ref, id, label, children }: PopoverProps) {
  return (
    <div
      ref={ref}
      id={id}
      popover="auto"
      role="group"
      aria-label={label}
      tabIndex={-1}
      className={styles.popover}
    >
      {children}
    </div>
  );
}
