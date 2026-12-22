import { useEffect, useEffectEvent } from 'react';

/** Actions by `KeyboardEvent.key`. Letters are matched in lower case. */
export type Shortcuts = Readonly<Record<string, (() => void) | undefined>>;

/** A control reached by keyboard keeps its own keys. After a mouse click, shortcuts still work. */
function handlesOwnKeys(target: EventTarget | null, key: string): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, select, textarea, dialog')) return true;
  const isActivation = key === ' ' || key === 'Enter';
  return isActivation && target.closest('button:focus-visible, a:focus-visible') !== null;
}

export function usePlayerShortcuts(shortcuts: Shortcuts): void {
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (handlesOwnKeys(event.target, event.key)) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const action = shortcuts[key];
    if (!action) return;
    event.preventDefault();
    action();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
