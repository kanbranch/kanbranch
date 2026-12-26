import { useReactFlow, type Viewport, type XYPosition } from "@xyflow/react";
import { type RefObject, useEffect } from "react";
import type { TreeWheel } from "@/settings/tree-wheel";

/** How many pixels a line is, for browsers that count the wheel's turns in lines. */
const LINE_PX = 20;
/** How much a pixel of the wheel's turn zooms, as a power of two, as React Flow does. */
const ZOOM_PER_PX = 0.002;

type WheelPress = Pick<
  WheelEvent,
  "deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"
>;

/** What a turn of the wheel does to the tree: move it by pixels, or zoom it by a factor. */
export type WheelEffect =
  | { readonly kind: "scroll"; readonly x: number; readonly y: number }
  | { readonly kind: "zoom"; readonly factor: number };

/**
 * What a turn of the wheel does, by the viewer's `wheel`, or undefined with Ctrl, which touchpads
 * report for a pinch: React Flow zooms by those. Wheels that turn sideways scroll that way.
 */
export function wheelEffect(turn: WheelPress, wheel: TreeWheel): WheelEffect | undefined {
  if (turn.ctrlKey || turn.metaKey) {
    return undefined;
  }
  const unit = pixelsPerUnit(turn);
  const x = turn.deltaX * unit;
  const y = turn.deltaY * unit;
  const held = turn.shiftKey ? "shift" : turn.altKey ? "alt" : "plain";
  if (held === "plain" && Math.abs(x) > Math.abs(y)) {
    return { kind: "scroll", x, y: wheel.plain === "vertical" ? y : 0 };
  }
  // Some browsers turn the wheel sideways for Shift themselves.
  const by = y === 0 ? x : y;
  switch (wheel[held]) {
    case "zoom":
      return { kind: "zoom", factor: zoomFactorOf(by) };
    case "vertical":
      // Touchpads move both ways at once.
      return { kind: "scroll", x: held === "plain" ? x : 0, y: by };
    case "horizontal":
      return { kind: "scroll", x: by, y: 0 };
  }
}

/** How much a turn of the wheel zooms, whatever is held with it. */
export function wheelZoomFactor(turn: Pick<WheelEvent, "deltaY" | "deltaMode">): number {
  return zoomFactorOf(turn.deltaY * pixelsPerUnit(turn));
}

function zoomFactorOf(pixels: number): number {
  return 2 ** (-pixels * ZOOM_PER_PX);
}

function pixelsPerUnit({ deltaMode }: Pick<WheelEvent, "deltaMode">): number {
  return deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : LINE_PX;
}

/** `viewport` at another `zoom`, with what shows at `point`, a spot of the view, staying there. */
export function zoomedAround(viewport: Viewport, point: XYPosition, zoom: number): Viewport {
  const by = zoom / viewport.zoom;
  return {
    x: point.x - (point.x - viewport.x) * by,
    y: point.y - (point.y - viewport.y) * by,
    zoom,
  };
}

/** Scrolls and zooms the tree in `view` by the wheel, but with Ctrl, which React Flow does. */
export function useTreeWheelTurns(
  view: RefObject<HTMLElement | null>,
  wheel: TreeWheel,
  { minZoom, maxZoom }: { minZoom: number; maxZoom: number },
): void {
  const { getViewport, setViewport } = useReactFlow();
  useEffect(() => {
    const element = view.current;
    function onWheel(event: WheelEvent): void {
      const effect = wheelEffect(event, wheel);
      const isOnTree =
        event.target instanceof Element && event.target.closest(".react-flow__renderer") !== null;
      if (element === null || effect === undefined || !isOnTree) {
        return;
      }
      // The browser would go back a page at the end of a sideways swipe.
      event.preventDefault();
      event.stopPropagation();
      const viewport = getViewport();
      const { x, y, zoom } = viewport;
      if (effect.kind === "scroll") {
        void setViewport({ x: x - effect.x, y: y - effect.y, zoom });
        return;
      }
      const next = Math.min(maxZoom, Math.max(minZoom, zoom * effect.factor));
      // What is under the pointer stays there.
      const box = element.getBoundingClientRect();
      const pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
      void setViewport(zoomedAround(viewport, pointer, next));
    }
    // React's own wheel listeners are passive, and can't prevent anything.
    element?.addEventListener("wheel", onWheel, { capture: true, passive: false });
    return () => element?.removeEventListener("wheel", onWheel, { capture: true });
  }, [view, wheel, minZoom, maxZoom, getViewport, setViewport]);
}
