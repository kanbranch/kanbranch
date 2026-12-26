import type { PointerEvent } from "react";

/** How long a finger rests before it is a long press, as long as phones take. */
export const LONG_PRESS_MS = 500;
/** How far a finger slips before it is a drag, in pixels. */
const SLIP_PX = 10;

/**
 * Opens a menu of our own on a long press by touch, for browsers that don't, such as Safari on
 * phones: give it to the `onPointerDownCapture` of what opens the menu on `contextmenu`, which it
 * sends. Once that event is taken, the finger does nothing else until it lifts, so it neither drags
 * what is under it nor closes the menu.
 */
export function menuOnLongPress(press: PointerEvent<HTMLElement>): void {
  const { pointerType, clientX, clientY, target } = press;
  if (pointerType !== "touch" || !press.isPrimary) {
    return;
  }
  const waiting = new AbortController();
  const options = { capture: true, signal: waiting.signal };
  const timer = window.setTimeout(() => {
    waiting.abort();
    const menu = { bubbles: true, cancelable: true, clientX, clientY };
    const isTaken = !target.dispatchEvent(new MouseEvent("contextmenu", menu));
    if (isTaken) {
      ignoreFinger();
    }
  }, LONG_PRESS_MS);
  waiting.signal.addEventListener("abort", () => window.clearTimeout(timer));

  window.addEventListener(
    "pointermove",
    (event) => {
      if (Math.hypot(event.clientX - clientX, event.clientY - clientY) > SLIP_PX) {
        waiting.abort();
      }
    },
    options,
  );
  // Another finger, as to pinch, or the end of this one.
  for (const type of ["pointerdown", "pointerup", "pointercancel"]) {
    window.addEventListener(type, () => waiting.abort(), options);
  }
}

/** Keeps the finger that is down from moving anything, and from clicking when it lifts. */
function ignoreFinger(): void {
  const listening = new AbortController();
  const options = { capture: true, passive: false, signal: listening.signal };
  window.addEventListener("pointermove", (event) => event.stopPropagation(), options);
  window.addEventListener(
    "touchmove",
    (event) => {
      event.stopPropagation();
      // The browser would scroll otherwise.
      event.preventDefault();
    },
    options,
  );
  window.addEventListener(
    "touchend",
    (event) => {
      event.preventDefault();
      listening.abort();
    },
    options,
  );
  window.addEventListener("touchcancel", () => listening.abort(), options);
}
