import { useAppUpdate } from '../../pwa/useAppUpdate.ts';
import styles from './UpdateNotice.module.css';

/** Offers a new version. It is never applied by itself, because that would interrupt playback. */
export function UpdateNotice() {
  const { updateReady, applyUpdate } = useAppUpdate();
  if (!updateReady) return null;
  return (
    <div className={styles.notice} role="status">
      A new version is ready.
      <button type="button" onClick={applyUpdate}>
        Update
      </button>
    </div>
  );
}
