import { useRef } from "react";
import { haptic } from "@/lib/platform";

/**
 * Press and hold, the phone's version of a right-click. Returns handlers to spread on the
 * element, and `consumed()`, which tells its click handler that the press already did something.
 */
export function useLongPress(onLongPress: () => void, ms = 420) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  const cancel = () => {
    clearTimeout(timer.current);
    start.current = null;
  };

  return {
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          fired.current = true;
          haptic.press();
          onLongPress();
        }, ms);
      },
      // A finger that moves is scrolling, not holding.
      onPointerMove: (e: React.PointerEvent) => {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
    /** True once per long press: call it in onClick and skip the click when it is. */
    consumed: () => {
      const was = fired.current;
      fired.current = false;
      return was;
    },
  };
}
