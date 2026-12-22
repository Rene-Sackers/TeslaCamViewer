import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import styles from './IconButton.module.css';

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children' | 'aria-label'> {
  icon: LucideIcon;
  /** Shown as tooltip and read by screen readers. */
  label: string;
  size?: 'medium' | 'large';
  /** For buttons that switch something on and off. */
  active?: boolean;
}

export function IconButton({
  icon: Icon,
  label,
  size = 'medium',
  active,
  className = '',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      data-size={size}
      className={`${styles.button} ${className}`}
      {...rest}
    >
      <Icon aria-hidden size={size === 'large' ? 28 : 20} />
    </button>
  );
}
