import { useState } from 'react';
import { createReport } from '../../diagnostics.ts';
import styles from './CopyReportButton.module.css';

/** Copies technical details, for when something does not work on the device of the user. */
export function CopyReportButton() {
  const [label, setLabel] = useState('Copy technical details');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(createReport());
      setLabel('Copied');
    } catch {
      setLabel('The browser does not allow copying');
    }
  };
  return (
    <button type="button" className={styles.button} onClick={() => void copy()}>
      {label}
    </button>
  );
}
