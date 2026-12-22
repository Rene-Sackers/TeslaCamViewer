import { useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export interface AppUpdate {
  updateReady: boolean;
  applyUpdate(): void;
}

/** Registers the service worker, so call it once, in a component that stays mounted. */
export function useAppUpdate(): AppUpdate {
  const requested = useRef(false);
  const activatedElsewhere = useRef(false);

  const {
    needRefresh: [updateReady],
    updateServiceWorker,
  } = useRegisterSW({
    // Also called when another tab applied the update. This tab may be playing, so leave it alone.
    onNeedReload() {
      if (requested.current) window.location.reload();
      else activatedElsewhere.current = true;
    },
  });

  function applyUpdate() {
    requested.current = true;
    if (activatedElsewhere.current) window.location.reload();
    else void updateServiceWorker();
  }

  return { updateReady, applyUpdate };
}
