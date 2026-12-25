import { type PointerEvent, useMemo } from "react";
import { useStoredValue } from "@/components/use-stored-value";
import { MOUSE_BUTTONS, PAN_ACTIONS, useKeyBindings } from "@/settings/key-bindings";
import { useHeldKey } from "@/settings/use-shortcut";

/** What the tree is for: selecting and moving cards, or only looking around it. */
export type TreeMode = "select" | "drag";

/** What drags the whole tree now: these mouse buttons, as `event.button` counts them. */
export type PanButtons = readonly number[];

const LEFT_BUTTON = 0;

/** Whether the left button drags the tree, rather than what is on it. */
export function leftButtonPans(buttons: PanButtons): boolean {
  return buttons.includes(LEFT_BUTTON);
}

/**
 * The buttons that drag the tree by `binding`, the viewer's own: its mouse button, or the left one
 * while its key is `held`.
 */
export function panButtonsOf(binding: string | null, held: boolean): PanButtons {
  const button = binding === null ? -1 : MOUSE_BUTTONS.indexOf(binding);
  return button !== -1 ? [button] : held ? [LEFT_BUTTON] : [];
}

/** What React Flow takes from the mode and from what drags the tree. */
export function modeProps(mode: TreeMode, buttons: PanButtons) {
  const editing = mode === "select" && !leftButtonPans(buttons);
  return {
    panOnDrag: [...buttons],
    selectionOnDrag: editing,
    nodesDraggable: editing,
    nodesConnectable: editing,
    elementsSelectable: mode === "select",
  };
}

/** What drags the tree in `mode`, current as the viewer holds its key. */
export function usePanButtons(mode: TreeMode): PanButtons {
  const binding = useKeyBindings()[PAN_ACTIONS[mode]];
  const held = useHeldKey(binding);
  return useMemo(() => panButtonsOf(binding, held), [binding, held]);
}

/** The viewer's mode, which this browser keeps. */
export function useTreeMode(): [TreeMode, (mode: TreeMode) => void] {
  return useStoredValue<TreeMode>(
    "kanbranch-tree-mode",
    (stored) => (stored === "drag" ? "drag" : "select"),
    String,
  );
}

/**
 * Marks the tree with `data-panning` while one of the `buttons` that pan it is down, for a grabbing cursor.
 * Presses on its panels, and on what doesn't pan, as buttons (`noPanClass`), leave it alone.
 */
export function markPanning(
  { button, pointerId, target, currentTarget }: PointerEvent<HTMLElement>,
  buttons: PanButtons,
  noPanClass: string,
): void {
  const pans =
    buttons.includes(button) &&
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
