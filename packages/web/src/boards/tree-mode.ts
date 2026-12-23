import type { PointerEvent } from "react";
import { useStoredValue } from "@/components/use-stored-value";

/** What the left button does in the tree: select and move cards, or drag the whole tree. */
export type TreeMode = "select" | "drag";

/** What React Flow takes from each mode. The right button pans in both. */
export const MODE_PROPS = {
  select: {
    panOnDrag: [2],
    selectionOnDrag: true,
    nodesDraggable: true,
    nodesConnectable: true,
    elementsSelectable: true,
  },
  drag: {
    panOnDrag: [0, 2],
    selectionOnDrag: false,
    nodesDraggable: false,
    nodesConnectable: false,
    elementsSelectable: false,
  },
} satisfies Record<TreeMode, object>;

/** The viewer's mode, which this browser keeps. */
export function useTreeMode(): [TreeMode, (mode: TreeMode) => void] {
  return useStoredValue<TreeMode>(
    "kanbranch-tree-mode",
    (stored) => (stored === "drag" ? "drag" : "select"),
    String,
  );
}

/**
 * Marks the tree with `data-panning` while a button that pans it is down, for a grabbing cursor.
 * Presses on its panels, and on what doesn't pan, as buttons (`noPanClass`), leave it alone.
 */
export function markPanning(
  { button, pointerId, target, currentTarget }: PointerEvent<HTMLElement>,
  mode: TreeMode,
  noPanClass: string,
): void {
  const pans =
    MODE_PROPS[mode].panOnDrag.includes(button) &&
    target instanceof Element &&
    target.closest(".react-flow__renderer") !== null &&
    target.closest(`.${noPanClass}`) === null;
  if (!pans) {
    return;
  }
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };
  function end(event: globalThis.PointerEvent): void {
    if (event.pointerId === pointerId) {
      listening.abort();
      currentTarget.removeAttribute("data-panning");
    }
  }
  currentTarget.setAttribute("data-panning", "");
  window.addEventListener("pointerup", end, options);
  window.addEventListener("pointercancel", end, options);
}
