import type { ParsedLocation } from "@tanstack/react-router";
import { isPhone } from "@/lib/platform";

/*
 * Phones: moving between screens slides them like an iOS navigation stack. Going deeper, the new
 * screen comes in from the right; going back, the current one leaves to the right. The router
 * asks this file which way a navigation goes ("forward" or "back", animated in index.css), or
 * `false` for no animation.
 */

/**
 * iOS has its own animation for the swipe-from-the-edge back gesture, and has already played it
 * by the time the page hears about the navigation. Animating again would show the screen you just
 * left a second time, so a "back" that follows a touch on the left edge is not animated.
 */
let edgeStartX: number | null = null;
let edgeSwipeAt = 0;
let systemBack = false;

if (typeof window !== "undefined") {
  // An edge swipe starts at the left edge and then moves, or iOS takes it over (touchcancel).
  // A tap on the back button also starts near the edge, but ends where it began.
  const note = (e: TouchEvent) => {
    const t = e.changedTouches[0];
    if (!t) return;
    if (e.type === "touchstart") edgeStartX = t.clientX < 24 ? t.clientX : null;
    else if (edgeStartX !== null && (e.type === "touchcancel" || t.clientX - edgeStartX > 24))
      edgeSwipeAt = performance.now();
    if (e.type === "touchend" || e.type === "touchcancel") edgeStartX = null;
  };
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const)
    document.addEventListener(type, note, { passive: true, capture: true });
  window.addEventListener(
    "popstate",
    (e) => {
      const byBrowser =
        (e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true;
      systemBack = byBrowser || (edgeSwipeAt > 0 && performance.now() - edgeSwipeAt < 1500);
      edgeSwipeAt = 0;
    },
    { capture: true },
  );
}

const index = (l: ParsedLocation | undefined) =>
  (l?.state as { __TSR_index?: number } | undefined)?.__TSR_index;
const isPage = (l: ParsedLocation | undefined) => /\/p\/[^/]+$/.test(l?.pathname ?? "");

export function screenTransition({
  fromLocation,
  toLocation,
  pathChanged,
}: {
  fromLocation?: ParsedLocation;
  toLocation: ParsedLocation;
  pathChanged: boolean;
}): string[] | false {
  const bySystem = systemBack;
  systemBack = false;
  if (!fromLocation || !pathChanged || bySystem || !isPhone()) return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  // With the keyboard up the screen is changing size as well; sliding it too looks broken.
  const focused = document.activeElement as HTMLElement | null;
  if (focused?.matches?.('input, textarea, [contenteditable="true"]')) return false;

  const from = index(fromLocation);
  const to = index(toLocation);
  if (from === undefined || to === undefined) return false;
  if (to < from) return ["back"];
  if (to > from) return ["forward"];
  // Same place in history (a replace): leaving a page for the home screen still reads as "back".
  return isPage(fromLocation) && !isPage(toLocation) ? ["back"] : false;
}
