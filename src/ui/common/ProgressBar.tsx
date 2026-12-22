import type { Progress } from '../../library/loadLibrary.ts';
import styles from './ProgressBar.module.css';

interface ProgressBarProps {
  label: string;
  /** Undefined while the amount of work is not known yet. */
  progress?: Progress;
}

export function ProgressBar({ label, progress }: ProgressBarProps) {
  return (
    <progress
      className={styles.bar}
      aria-label={label}
      value={progress?.total === undefined ? undefined : progress.done}
      max={progress?.total}
    />
  );
}
