import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

const HOLD_MS = 500;
/** A finger that moves further than this is scrolling. */
const MAX_MOVEMENT_PX = 10;

interface Press {
  x: number;
  y: number;
  timer: ReturnType<typeof setTimeout>;
}

/** Event handlers for an element that reacts to a click, and to a long press or right click. */
export function useLongPress(onClick: (event: MouseEvent) => void, onLongPress: () => void) {
  const press = useRef<Press>(undefined);
  /** Lifting the finger after a long press can still count as a click. */
  const ignoreClick = useRef(false);

  const cancel = () => clearTimeout(press.current?.timer);
  useEffect(() => cancel, []);

  return {
    onPointerDown({ pointerType, clientX, clientY }: PointerEvent) {
      cancel();
      ignoreClick.current = false;
      if (pointerType === 'mouse') return;
      const timer = setTimeout(() => {
        ignoreClick.current = true;
        onLongPress();
      }, HOLD_MS);
      press.current = { x: clientX, y: clientY, timer };
    },
    onPointerMove({ clientX, clientY }: PointerEvent) {
      if (!press.current) return;
      const { x, y } = press.current;
      if (Math.hypot(clientX - x, clientY - y) > MAX_MOVEMENT_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu(event: MouseEvent) {
      event.preventDefault();
      // Phones send this for a long press too, which the timer handles.
      if ((event.nativeEvent as globalThis.PointerEvent).pointerType === 'mouse') onLongPress();
    },
    onClick(event: MouseEvent) {
      if (ignoreClick.current) ignoreClick.current = false;
      else onClick(event);
    },
  };
}
