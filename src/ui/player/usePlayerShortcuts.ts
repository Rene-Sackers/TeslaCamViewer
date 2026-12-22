import { useEffect, useEffectEvent, useRef } from 'react';

/** Actions by `KeyboardEvent.key`. Letters are matched in lower case. */
export type Shortcuts = Readonly<Record<string, (() => void) | undefined>>;

/** A control reached by keyboard keeps its own keys. After a mouse click, shortcuts still work. */
function handlesOwnKeys(
  target: EventTarget | null,
  key: string,
  focusedByKeyboard: boolean,
): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('select, textarea, dialog')) return true;
  const input = target.closest('input');
  if (input) return input.type !== 'checkbox' || key === ' ';
  const isActivation = key === ' ' || key === 'Enter';
  return isActivation && focusedByKeyboard && target.closest('button, a') !== null;
}

export function usePlayerShortcuts(shortcuts: Shortcuts): void {
  // Has to be recorded when the focus moves: browsers also show it as soon as a key is pressed.
  const focusedByKeyboard = useRef(false);

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (handlesOwnKeys(event.target, event.key, focusedByKeyboard.current)) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const action = shortcuts[key];
    if (!action) return;
    event.preventDefault();
    action();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKey(event);
    const recordFocus = ({ target }: FocusEvent) => {
      focusedByKeyboard.current = target instanceof Element && target.matches(':focus-visible');
    };
    window.addEventListener('keydown', listener);
    window.addEventListener('focusin', recordFocus);
    return () => {
      window.removeEventListener('keydown', listener);
      window.removeEventListener('focusin', recordFocus);
    };
  }, []);
}
