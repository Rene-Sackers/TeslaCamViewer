import { useAppUpdate } from '../../pwa/useAppUpdate.ts';
import { Toast } from '../common/Toast.tsx';

/** Offers a new version. It is never applied by itself, because that would interrupt playback. */
export function UpdateNotice() {
  const { updateReady, applyUpdate } = useAppUpdate();
  if (!updateReady) return null;
  return (
    <Toast actionLabel="Update" onAction={applyUpdate}>
      A new version is ready.
    </Toast>
  );
}
