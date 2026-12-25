import { useMemo } from "react";
import type { TreeMode } from "@/boards/tree-mode";
import { clearSetting, readSetting, storeSetting, useStoredSetting } from "./stored-setting";

/** What the viewer can choose a key for, or for the two that drag the tree, a mouse button too. */
export const BOUND_ACTIONS = [
  "toggleSidebar",
  "search",
  "undo",
  "redo",
  "selectMode",
  "dragMode",
  "fitTree",
  "removeLinks",
  "panInSelectMode",
  "panInDragMode",
] as const;
export type BoundAction = (typeof BOUND_ACTIONS)[number];

/** The actions a press of a key does, unlike those that last while it is held. */
export type ShortcutAction = Exclude<BoundAction, "panInSelectMode" | "panInDragMode">;

export const ACTION_LABELS: Readonly<Record<BoundAction, string>> = {
  toggleSidebar: "Collapse or expand the sidebar",
  search: "Search cards",
  undo: "Undo",
  redo: "Redo",
  selectMode: "Select mode",
  dragMode: "Drag mode",
  fitTree: "Fit the tree in view",
  removeLinks: "Remove the selected links",
  panInSelectMode: "Drag the tree",
  panInDragMode: "Drag the tree",
};

/** What drags the tree in each mode. */
export const PAN_ACTIONS = {
  select: "panInSelectMode",
  drag: "panInDragMode",
} as const satisfies Record<TreeMode, BoundAction>;

/** The mouse buttons that can drag the tree, in the order `event.button` counts them. */
export const MOUSE_BUTTONS: readonly string[] = ["left-button", "middle-button", "right-button"];

/**
 * What each action takes, or null when it has nothing: a mouse button, or a key as
 * `keyBindingOf` writes it, e.g. `mod+z`, where `mod` is Ctrl or Cmd.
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
    panInSelectMode: "right-button",
    panInDragMode: "left-button",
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
  if (binding === "left-button" && action === PAN_ACTIONS.select) {
    return "The left button selects cards in this mode.";
  }
  if (pans && binding.includes("+") && binding !== "+") {
    return "Choose one key, to hold while dragging.";
  }
  // Held to drag, Space presses nothing.
  if (KEPT_KEYS.test(binding) && !(pans && binding === "space")) {
    return `${bindingText(binding)} moves around the app and presses its buttons.`;
  }
  return undefined;
}

function isPanAction(action: BoundAction): boolean {
  return Object.values(PAN_ACTIONS).some((pan) => pan === action);
}

/**
 * The bindings after giving `binding` to `action`, and the action that had it, which is left with
 * none. The two that drag the tree may share one, as they are never in use together.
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
          (other) =>
            other !== action &&
            bindings[other] === binding &&
            !(isPanAction(other) && isPanAction(action)),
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
  const stored = storedBindings(bindings);
  if (stored === "{}") {
    clearSetting(STORAGE_KEY);
  } else {
    storeSetting(STORAGE_KEY, stored);
  }
  return taken;
}
