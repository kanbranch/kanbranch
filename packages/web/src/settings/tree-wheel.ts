import { useMemo } from "react";
import type { TreeMode } from "@/boards/tree-mode";
import { clearSetting, storeSetting, useStoredSetting } from "./stored-setting";

/** What a turn of the mouse wheel does in a board's tree. */
export const WHEEL_ACTIONS = ["zoom", "vertical", "horizontal"] as const;
export type WheelAction = (typeof WHEEL_ACTIONS)[number];

/** The ways to turn the wheel: alone, or with a key held. With Ctrl it always zooms. */
export const WHEEL_TURNS = ["plain", "shift", "alt"] as const;
export type WheelTurn = (typeof WHEEL_TURNS)[number];

/** What each way to turn the wheel does. Each action has one. */
export type TreeWheel = Readonly<Record<WheelTurn, WheelAction>>;

export const DEFAULT_TREE_WHEEL: TreeWheel = {
  plain: "zoom",
  shift: "horizontal",
  alt: "vertical",
};

/** `wheel` with `action` on `turn`, whose action goes where that one was. */
export function withWheelAction(wheel: TreeWheel, turn: WheelTurn, action: WheelAction): TreeWheel {
  const before = WHEEL_TURNS.find((other) => wheel[other] === action) ?? turn;
  return { ...wheel, [before]: wheel[turn], [turn]: action };
}

/** Where this browser keeps the wheel's actions in a mode, as mice differ between devices. */
function storageKey(mode: TreeMode): string {
  return `kanbranch-tree-wheel-${mode}`;
}

/** The actions in the order of `WHEEL_TURNS`, e.g. `zoom horizontal vertical`. */
function storedWheel(wheel: TreeWheel): string {
  return WHEEL_TURNS.map((turn) => wheel[turn]).join(" ");
}

/** The actions `storedWheel` wrote, or the defaults for anything else. */
function wheelFromStorage(stored: string | null): TreeWheel {
  const words = stored?.split(" ") ?? [];
  const [plain, shift, alt] = words.flatMap(
    (word) => WHEEL_ACTIONS.find((action) => action === word) ?? [],
  );
  const whole = words.length === WHEEL_TURNS.length && new Set(words).size === words.length;
  return whole && plain && shift && alt ? { plain, shift, alt } : DEFAULT_TREE_WHEEL;
}

/** Changes what the wheel does in the tree in `mode`, in every open tab at once. */
export function chooseTreeWheel(mode: TreeMode, wheel: TreeWheel): void {
  if (storedWheel(wheel) === storedWheel(DEFAULT_TREE_WHEEL)) {
    clearSetting(storageKey(mode));
  } else {
    storeSetting(storageKey(mode), storedWheel(wheel));
  }
}

/** What the wheel does in the tree in `mode`, in this browser. */
export function useTreeWheel(mode: TreeMode): TreeWheel {
  const stored = useStoredSetting(storageKey(mode));
  return useMemo(() => wheelFromStorage(stored), [stored]);
}
