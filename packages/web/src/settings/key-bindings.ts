import { useMemo } from "react";
import type { TreeMode } from "@/boards/tree-mode";
import { clearSetting, readSetting, storeSetting, useStoredSetting } from "./stored-setting";

/**
 * What the viewer can choose a key for, or for the two that drag the tree, a mouse button too, and
 * for the one that drags the kanban, only a button. The wheel's in each of the tree's modes are what holding their key makes the mouse wheel do.
 */
export const BOUND_ACTIONS = [
  "toggleSidebar",
  "search",
  "undo",
  "redo",
  "selectMode",
  "dragMode",
  "fitTree",
  "removeLinks",
  "panInKanban",
  "panInSelectMode",
  "panInDragMode",
  "zoomInSelectMode",
  "scrollVerticallyInSelectMode",
  "scrollHorizontallyInSelectMode",
  "zoomInDragMode",
  "scrollVerticallyInDragMode",
  "scrollHorizontallyInDragMode",
] as const;
export type BoundAction = (typeof BOUND_ACTIONS)[number];

/** The actions a press of a key does, unlike those that last while it is held. */
export type ShortcutAction = Exclude<
  BoundAction,
  `${string}In${"SelectMode" | "DragMode" | "Kanban"}`
>;

export const ACTION_LABELS: Readonly<Record<BoundAction, string>> = {
  toggleSidebar: "Collapse or expand the sidebar",
  search: "Search",
  undo: "Undo",
  redo: "Redo",
  selectMode: "Select mode",
  dragMode: "Drag mode",
  fitTree: "Fit the tree in view",
  removeLinks: "Remove the selected links",
  panInKanban: "Drag the board",
  panInSelectMode: "Drag the tree",
  panInDragMode: "Drag the tree",
  zoomInSelectMode: "Zoom modifier",
  scrollVerticallyInSelectMode: "Vertical scroll modifier",
  scrollHorizontallyInSelectMode: "Horizontal scroll modifier",
  zoomInDragMode: "Zoom modifier",
  scrollVerticallyInDragMode: "Vertical scroll modifier",
  scrollHorizontallyInDragMode: "Horizontal scroll modifier",
};

/** What drags the tree in each mode. */
export const PAN_ACTIONS = {
  select: "panInSelectMode",
  drag: "panInDragMode",
} as const satisfies Record<TreeMode, BoundAction>;

/** What a turn of the mouse wheel does in a board's tree. */
export const WHEEL_ACTIONS = ["zoom", "vertical", "horizontal"] as const;
export type WheelAction = (typeof WHEEL_ACTIONS)[number];

/** Whose key, held, makes the wheel do each of its actions in each mode. */
export const WHEEL_KEY_ACTIONS = {
  select: {
    zoom: "zoomInSelectMode",
    vertical: "scrollVerticallyInSelectMode",
    horizontal: "scrollHorizontallyInSelectMode",
  },
  drag: {
    zoom: "zoomInDragMode",
    vertical: "scrollVerticallyInDragMode",
    horizontal: "scrollHorizontallyInDragMode",
  },
} as const satisfies Record<TreeMode, Record<WheelAction, BoundAction>>;

/** The mouse buttons that can drag a board's views, in the order `event.button` counts them. */
export const MOUSE_BUTTONS: readonly string[] = ["left-button", "middle-button", "right-button"];

/** The mouse button `binding` is, as `event.button` counts them, or undefined for a key. */
export function mouseButtonOf(binding: string | null): number | undefined {
  const button = binding === null ? -1 : MOUSE_BUTTONS.indexOf(binding);
  return button === -1 ? undefined : button;
}

/**
 * What each action takes, or null when it has nothing: a mouse button, or a key as
 * `keyBindingOf` writes it, e.g. `mod+z`, where `mod` is Ctrl or Cmd, or for the wheel's, as
 * `heldKeyOf` does.
 */
export type KeyBindings = Readonly<Record<BoundAction, string | null>>;

/** Macs redo with Shift, and their delete key is what others call Backspace. */
export function defaultBindings(mac: boolean): KeyBindings {
  return {
    toggleSidebar: "mod+b",
    search: "mod+f",
    undo: "mod+z",
    redo: mac ? "mod+shift+z" : "mod+y",
    selectMode: "s",
    dragMode: "d",
    fitTree: "f",
    removeLinks: mac ? "backspace" : "delete",
    panInKanban: "right-button",
    panInSelectMode: "right-button",
    panInDragMode: "left-button",
    // The wheel alone zooms, unless the viewer chose otherwise.
    zoomInSelectMode: null,
    scrollVerticallyInSelectMode: "alt",
    scrollHorizontallyInSelectMode: "shift",
    zoomInDragMode: null,
    scrollVerticallyInDragMode: "alt",
    scrollHorizontallyInDragMode: "shift",
  };
}

const ON_MAC = /mac|iphone|ipad/i.test(navigator.platform);
export const DEFAULT_BINDINGS: KeyBindings = defaultBindings(ON_MAC);

const MODIFIER_KEYS = ["Control", "Meta", "Alt", "AltGraph", "Shift", "CapsLock", "Fn"];
/** What browsers name a press that isn't a key yet, such as an accent waiting for its letter. */
const UNFINISHED_KEYS = ["Dead", "Process", "Unidentified"];

type KeyPress = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/**
 * The binding a key press stands for, or undefined for a modifier alone. Shift only counts with
 * letters and named keys: it is already in what other keys type, such as `+`.
 */
export function keyBindingOf(press: KeyPress): string | undefined {
  if (MODIFIER_KEYS.includes(press.key) || UNFINISHED_KEYS.includes(press.key)) {
    return undefined;
  }
  const key = press.key === " " ? "space" : press.key.toLowerCase();
  const countsShift = key.length > 1 || /\p{L}/u.test(key);
  return [
    (press.ctrlKey || press.metaKey) && "mod+",
    press.altKey && "alt+",
    press.shiftKey && countsShift && "shift+",
    key,
  ]
    .filter((part) => part !== false)
    .join("");
}

/** The key to hold that a press stands for: as `keyBindingOf`, but modifiers count by themselves. */
export function heldKeyOf(press: KeyPress): string | undefined {
  switch (press.key) {
    case "Shift":
      return "shift";
    case "Alt":
      return "alt";
    case "Control":
    case "Meta":
      return "mod";
    default:
      return keyBindingOf(press);
  }
}

/** Whether a binding holds Ctrl, Cmd or Alt, so that it types nothing in a field. */
export function isCommand(binding: string): boolean {
  return /^(mod|alt)\+/.test(binding);
}

const KEY_NAMES: Readonly<Record<string, string>> = {
  "left-button": "Left button",
  "middle-button": "Middle button",
  "right-button": "Right button",
  "mod+": ON_MAC ? "Cmd" : "Ctrl",
  "alt+": ON_MAC ? "Option" : "Alt",
  alt: ON_MAC ? "Option" : "Alt",
  "shift+": "Shift",
  arrowup: "Up",
  arrowdown: "Down",
  arrowleft: "Left",
  arrowright: "Right",
  pageup: "Page Up",
  pagedown: "Page Down",
};

/** A binding in words, e.g. `Ctrl+Z`. */
export function bindingText(binding: string): string {
  const parts: string[] = [];
  let rest = binding;
  for (const modifier of ["mod+", "alt+", "shift+"]) {
    if (rest.startsWith(modifier)) {
      parts.push(KEY_NAMES[modifier] ?? modifier);
      rest = rest.slice(modifier.length);
    }
  }
  return [...parts, KEY_NAMES[rest] ?? rest.charAt(0).toUpperCase() + rest.slice(1)].join("+");
}

/** `label` with the keys of what it names, if it has any, e.g. `Fit view (F)`. */
export function withKeys(label: string, binding: string | null): string {
  return binding === null ? label : `${label} (${bindingText(binding)})`;
}

/** What moves the focus and presses buttons, with or without Shift. */
const KEPT_KEYS = /^(shift\+)?(tab|enter|escape|space|arrow(up|down|left|right))$/;

/** Why `action` can't take `binding`, in words, or undefined when it can. */
export function bindingProblem(action: BoundAction, binding: string): string | undefined {
  const pans = isPanAction(action);
  const turnsWheel = isWheelAction(action);
  if (binding === "left-button" && action === PAN_ACTIONS.select) {
    return "The left button selects cards in this mode.";
  }
  if (action === "panInKanban" && mouseButtonOf(binding) === undefined) {
    return "Choose a mouse button.";
  }
  if (action === "panInKanban" && binding === "left-button") {
    return "The left button moves cards.";
  }
  if (pans && binding.includes("+") && binding !== "+") {
    return "Choose one key, to hold while dragging.";
  }
  if (turnsWheel && binding === "mod") {
    return "Ctrl and the wheel always zoom.";
  }
  if (turnsWheel && binding.includes("+") && binding !== "+") {
    return "Choose one key, to hold while turning the wheel.";
  }
  // Held to drag or scroll, Space presses nothing.
  if (KEPT_KEYS.test(binding) && !((pans || turnsWheel) && binding === "space")) {
    return `${bindingText(binding)} moves around the app and presses its buttons.`;
  }
  return undefined;
}

/** Whether `action` drags what a board view shows, so that it takes mouse buttons. */
export function isPanAction(action: BoundAction): boolean {
  return action === "panInKanban" || Object.values(PAN_ACTIONS).some((pan) => pan === action);
}

/** Whether `action` is the key that, held, changes what the wheel does. */
export function isWheelAction(action: BoundAction): boolean {
  return Object.values(WHEEL_KEY_ACTIONS).some((keys) =>
    Object.values(keys).some((key) => key === action),
  );
}

/** The only board view, or mode of the tree, `action` works in, if there is one. */
function placeOf(action: BoundAction): TreeMode | "kanban" | undefined {
  if (action === "panInKanban") {
    return "kanban";
  }
  return (["select", "drag"] as const).find(
    (mode) =>
      PAN_ACTIONS[mode] === action ||
      Object.values(WHEEL_KEY_ACTIONS[mode]).some((key) => key === action),
  );
}

/** Whether two actions are never in use together, as they belong to different views or modes. */
function areApart(one: BoundAction, other: BoundAction): boolean {
  const [place, otherPlace] = [placeOf(one), placeOf(other)];
  return place !== undefined && otherPlace !== undefined && place !== otherPlace;
}

/**
 * The bindings after giving `binding` to `action`, and the action that had it, which is left with
 * none. Actions of the kanban and of each mode of the tree may share one.
 */
export function withBinding(
  bindings: KeyBindings,
  action: BoundAction,
  binding: string | null,
): { bindings: KeyBindings; taken: BoundAction | undefined } {
  const taken =
    binding === null
      ? undefined
      : BOUND_ACTIONS.find(
          (other) => other !== action && bindings[other] === binding && !areApart(other, action),
        );
  return {
    bindings: {
      ...bindings,
      ...(taken !== undefined && { [taken]: null }),
      [action]: binding,
    },
    taken,
  };
}

/** Where this browser keeps the bindings that differ from the defaults, as JSON. */
const STORAGE_KEY = "kanbranch-key-bindings";

export function storedBindings(bindings: KeyBindings): string {
  return JSON.stringify(
    Object.fromEntries(
      BOUND_ACTIONS.filter((action) => bindings[action] !== DEFAULT_BINDINGS[action]).map(
        (action) => [action, bindings[action]],
      ),
    ),
  );
}

/** The bindings `storedBindings` wrote, over the defaults, with anything else left out. */
export function bindingsFromStorage(stored: string | null): KeyBindings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored ?? "{}");
  } catch {
    // Written by something else, or by hand: the keys go back to their defaults.
    return DEFAULT_BINDINGS;
  }
  if (typeof parsed !== "object" || parsed === null) {
    return DEFAULT_BINDINGS;
  }
  const changed = Object.entries(parsed).filter(
    ([action, binding]) =>
      BOUND_ACTIONS.some((known) => known === action) &&
      (binding === null || typeof binding === "string"),
  );
  return { ...DEFAULT_BINDINGS, ...Object.fromEntries(changed) };
}

/** The viewer's keys, kept by this browser, as keyboards and mice differ between devices. */
export function useKeyBindings(): KeyBindings {
  const stored = useStoredSetting(STORAGE_KEY);
  return useMemo(() => bindingsFromStorage(stored), [stored]);
}

/** Gives `binding` to `action` in every open tab, returning the action it was taken from. */
export function chooseBinding(
  action: BoundAction,
  binding: string | null,
): BoundAction | undefined {
  const { bindings, taken } = withBinding(
    bindingsFromStorage(readSetting(STORAGE_KEY)),
    action,
    binding,
  );
  saveBindings(bindings);
  return taken;
}

/** Gives `to` the key of `from`, which is left with none, in every open tab. */
export function passBinding(from: BoundAction, to: BoundAction): void {
  const bindings = bindingsFromStorage(readSetting(STORAGE_KEY));
  saveBindings({ ...bindings, [from]: null, [to]: bindings[from] });
}

function saveBindings(bindings: KeyBindings): void {
  const stored = storedBindings(bindings);
  if (stored === "{}") {
    clearSetting(STORAGE_KEY);
  } else {
    storeSetting(STORAGE_KEY, stored);
  }
}
