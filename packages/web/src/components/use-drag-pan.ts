import { type MouseEvent, type PointerEvent, useRef } from "react";

/** How far a press moves before it pans, so that a right click still opens the menu. */
const PAN_THRESHOLD = 4;

/** Where a press is left to the browser: fields, to paste into, and links. */
const KEEPS_PRESS = "input, textarea, select, [contenteditable], a[href]";

const MIDDLE_BUTTON = 1;
const RIGHT_BUTTON = 2;

/** Something a pan scrolls, and where it was when the pan began. */
interface Scrolled {
  readonly element: Element;
  readonly left: number;
  readonly top: number;
}

interface Pan {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly sideways: Scrolled | undefined;
  readonly upright: Scrolled | undefined;
  moved: boolean;
}

/** What makes an element pan by drags, for spreading on it. */
export interface PanHandlers {
  readonly onMouseDown: (event: MouseEvent<HTMLElement>) => void;
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  readonly onContextMenu: (event: MouseEvent<HTMLElement>) => void;
}

/**
 * Lets a drag with `button`, as `event.button` counts them, move what an element shows, as a hand
 * moves paper: the nearest boxes under the pointer that scroll sideways and up and down, the
 * element included, follow the pointer. Without a button, nothing pans. A right click that doesn't move still opens the browser's menu, except
 * where browsers open it as the button goes down (macOS): there the element offers none, or it
 * would stop the drag. Fields and links keep their presses.
 *
 * Spread the handlers on the element. It has `data-panning` while it pans, e.g. for a grabbing
 * cursor, set on the element itself: rendering a big board again would hold up the drag's start.
 */
export function useDragPan(button: number | undefined): PanHandlers {
  const pan = useRef<Pan | undefined>(undefined);

  function end(event: PointerEvent<HTMLElement>): void {
    if (pan.current?.pointerId !== event.pointerId) {
      return;
    }
    if (pan.current.moved && button === RIGHT_BUTTON) {
      turnDownNextMenu();
    }
    pan.current = undefined;
    event.currentTarget.removeAttribute("data-panning");
  }

  return {
    onMouseDown: (event) => {
      // Browsers would start scrolling by themselves, on Windows.
      if (button === MIDDLE_BUTTON && event.button === button && pan.current !== undefined) {
        event.preventDefault();
      }
    },
    onPointerDown: (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.button !== button || target === null || target.closest(KEEPS_PRESS)) {
        return;
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      pan.current = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        sideways: scrolledAt(target, event.currentTarget, "x"),
        upright: scrolledAt(target, event.currentTarget, "y"),
        moved: false,
      };
    },
    onPointerMove: (event) => {
      const current = pan.current;
      if (current?.pointerId !== event.pointerId) {
        return;
      }
      const by = { x: event.clientX - current.x, y: event.clientY - current.y };
      if (!current.moved && Math.hypot(by.x, by.y) < PAN_THRESHOLD) {
        return;
      }
      if (!current.moved) {
        current.moved = true;
        event.currentTarget.setAttribute("data-panning", "");
      }
      if (current.sideways !== undefined) {
        current.sideways.element.scrollLeft = current.sideways.left - by.x;
      }
      if (current.upright !== undefined) {
        current.upright.element.scrollTop = current.upright.top - by.y;
      }
    },
    onPointerUp: end,
    onPointerCancel: end,
    onContextMenu: (event) => {
      if (pan.current !== undefined) {
        event.preventDefault();
      }
    },
  };
}

/**
 * Keeps the browser's menu closed after drags with the right button, for elements that something
 * else pans, such as React Flow: give it to their `onPointerDownCapture`. As with
 * `useDragPan`, a right click that doesn't move still opens the menu where browsers open it
 * on release, and fields and links keep theirs. Where they open it on the press, which is turned
 * down too, a click that doesn't move sends a `contextmenu` event on release, for menus of our own.
 */
export function withoutMenuAfterDrag(press: PointerEvent<HTMLElement>): void {
  const { button, pointerId, clientX, clientY, target } = press;
  if (button !== RIGHT_BUTTON || !(target instanceof Element) || target.closest(KEEPS_PRESS)) {
    return;
  }
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };
  let moved = false;
  let turnedDown = false;

  function end(event: globalThis.PointerEvent): void {
    if (event.pointerId !== pointerId) {
      return;
    }
    listening.abort();
    if (moved) {
      turnDownNextMenu();
    } else if (turnedDown && event.type === "pointerup") {
      const menu = { bubbles: true, cancelable: true, clientX, clientY, button: RIGHT_BUTTON };
      target.dispatchEvent(new MouseEvent("contextmenu", menu));
    }
  }

  window.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerId === pointerId) {
        moved ||= Math.hypot(event.clientX - clientX, event.clientY - clientY) >= PAN_THRESHOLD;
      }
    },
    options,
  );
  window.addEventListener("pointerup", end, options);
  window.addEventListener("pointercancel", end, options);
  // One that opens while the button is down would stop the drag.
  window.addEventListener(
    "contextmenu",
    (event) => {
      turnDown(event);
      turnedDown = true;
    },
    options,
  );
}

/** Keeps the browser's menu closed, and those of our own that would open instead. */
function turnDown(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * Turns down the menu that the release of a pan opens, wherever the pointer ended up, until the
 * next press.
 */
function turnDownNextMenu(): void {
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };
  window.addEventListener(
    "contextmenu",
    (event) => {
      turnDown(event);
      listening.abort();
    },
    options,
  );
  window.addEventListener("pointerdown", () => listening.abort(), options);
}

/**
 * The nearest box from `target` up to `root` that can scroll along `axis`, and where it is
 * scrolled to, or undefined when none can.
 */
function scrolledAt(target: Element, root: Element, axis: "x" | "y"): Scrolled | undefined {
  for (let element: Element | null = target; element !== null; element = element.parentElement) {
    if (canScroll(element, axis)) {
      return { element, left: element.scrollLeft, top: element.scrollTop };
    }
    if (element === root) {
      return undefined;
    }
  }
  return undefined;
}

function canScroll(element: Element, axis: "x" | "y"): boolean {
  const style = getComputedStyle(element);
  const overflow = axis === "x" ? style.overflowX : style.overflowY;
  if (overflow !== "auto" && overflow !== "scroll") {
    return false;
  }
  return axis === "x"
    ? element.scrollWidth > element.clientWidth
    : element.scrollHeight > element.clientHeight;
}
