import { type MouseEvent, type PointerEvent, useRef, useState } from "react";

/** How far a right press moves before it pans, so that a right click still opens the menu. */
const PAN_THRESHOLD = 4;

/** Where a right press keeps the browser's own menu: fields, to paste into, and links. */
const KEEPS_MENU = "input, textarea, select, [contenteditable], a[href]";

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

/** What makes an element pan by right drags, for spreading on it. */
export interface PanHandlers {
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  readonly onContextMenu: (event: MouseEvent<HTMLElement>) => void;
}

/**
 * Lets a drag with the right button move what an element shows, as a hand moves paper: the
 * nearest boxes under the pointer that scroll sideways and up and down, the element included,
 * follow the pointer. A right click that doesn't move still opens the browser's menu, except
 * where browsers open it as the button goes down (macOS): there the element offers none, or it
 * would stop the drag. Fields and links keep their menu.
 *
 * Spread `handlers` on the element; `panning` is true while it pans, e.g. for a grabbing cursor.
 */
export function useRightDragPan(): { handlers: PanHandlers; panning: boolean } {
  const pan = useRef<Pan | undefined>(undefined);
  const [panning, setPanning] = useState(false);

  function end(event: PointerEvent<HTMLElement>): void {
    if (pan.current?.pointerId !== event.pointerId) {
      return;
    }
    if (pan.current.moved) {
      turnDownNextMenu();
    }
    pan.current = undefined;
    setPanning(false);
  }

  return {
    panning,
    handlers: {
      onPointerDown: (event) => {
        const target = event.target instanceof Element ? event.target : null;
        if (event.button !== RIGHT_BUTTON || target === null || target.closest(KEEPS_MENU)) {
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
          setPanning(true);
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
    },
  };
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
      event.preventDefault();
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
