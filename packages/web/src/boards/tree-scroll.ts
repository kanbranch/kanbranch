import { useReactFlow } from "@xyflow/react";
import { type RefObject, useEffect } from "react";
import type { TreeWheel } from "@/settings/tree-wheel";
import type { Point } from "./tree-shape";

/** How many pixels a line is, for browsers that count the wheel's turns in lines. */
const LINE_PX = 20;

type WheelTurn = Pick<
  WheelEvent,
  "deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "metaKey" | "shiftKey"
>;

/**
 * How far a turn of the wheel scrolls the tree, in pixels, or undefined when it zooms: with Ctrl,
 * as touchpads report a pinch, and up and down unless `wheel` says to scroll. Horizontal wheels,
 * and Shift with a vertical one, always scroll sideways.
 */
export function scrollOf(turn: WheelTurn, wheel: TreeWheel): Point | undefined {
  if (turn.ctrlKey || turn.metaKey) {
    return undefined;
  }
  const unit = turn.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : LINE_PX;
  // Some browsers turn the wheel sideways for Shift themselves.
  const sideways = turn.shiftKey && turn.deltaX === 0;
  const x = (sideways ? turn.deltaY : turn.deltaX) * unit;
  const y = sideways ? 0 : turn.deltaY * unit;
  if (wheel === "scroll") {
    return { x, y };
  }
  return Math.abs(x) > Math.abs(y) ? { x, y: 0 } : undefined;
}

/** Scrolls the tree in `view` by the turns of the wheel that don't zoom, which React Flow does. */
export function useTreeScroll(view: RefObject<HTMLElement | null>, wheel: TreeWheel): void {
  const { getViewport, setViewport } = useReactFlow();
  useEffect(() => {
    const element = view.current;
    function onWheel(event: WheelEvent): void {
      const by = scrollOf(event, wheel);
      const isOnTree =
        event.target instanceof Element && event.target.closest(".react-flow__renderer") !== null;
      if (by === undefined || !isOnTree) {
        return;
      }
      // The browser would go back a page at the end of a sideways swipe.
      event.preventDefault();
      event.stopPropagation();
      const { x, y, zoom } = getViewport();
      void setViewport({ x: x - by.x, y: y - by.y, zoom });
    }
    // React's own wheel listeners are passive, and can't prevent anything.
    element?.addEventListener("wheel", onWheel, { capture: true, passive: false });
    return () => element?.removeEventListener("wheel", onWheel, { capture: true });
  }, [view, wheel, getViewport, setViewport]);
}
