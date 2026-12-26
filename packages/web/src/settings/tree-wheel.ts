import { useMemo } from "react";
import type { TreeMode } from "@/boards/tree-mode";
import {
  type BoundAction,
  passBinding,
  useKeyBindings,
  WHEEL_ACTIONS,
  WHEEL_KEY_ACTIONS,
  type WheelAction,
} from "./key-bindings";
import { clearSetting, readSetting, storeSetting, useStoredSetting } from "./stored-setting";

/** What the wheel does in a mode of the tree. With Ctrl it always zooms. */
export interface TreeWheel {
  /** What it does by itself. */
  readonly alone: WheelAction;
  /** The key that makes it do each action while held, or null. The one of `alone` has none. */
  readonly keys: Readonly<Record<WheelAction, string | null>>;
}

export const DEFAULT_WHEEL_ACTION: WheelAction = "zoom";

/** Where this browser keeps what the wheel does by itself in a mode, as mice differ. */
function storageKey(mode: TreeMode): string {
  return `kanbranch-tree-wheel-${mode}`;
}

function actionFromStorage(stored: string | null): WheelAction {
  return WHEEL_ACTIONS.find((action) => action === stored) ?? DEFAULT_WHEEL_ACTION;
}

/**
 * Makes the wheel do `action` by itself in `mode`, in every open tab at once. The key that did
 * it goes to what the wheel did before.
 */
export function chooseWheelAction(mode: TreeMode, action: WheelAction): void {
  const before = actionFromStorage(readSetting(storageKey(mode)));
  if (action === before) {
    return;
  }
  passBinding(WHEEL_KEY_ACTIONS[mode][action], WHEEL_KEY_ACTIONS[mode][before]);
  if (action === DEFAULT_WHEEL_ACTION) {
    clearSetting(storageKey(mode));
  } else {
    storeSetting(storageKey(mode), action);
  }
}

/** What the wheel does in the tree in `mode`, in this browser. */
export function useTreeWheel(mode: TreeMode): TreeWheel {
  const alone = actionFromStorage(useStoredSetting(storageKey(mode)));
  const bindings = useKeyBindings();
  return useMemo(() => {
    const keyOf = (action: WheelAction) => {
      const key: BoundAction = WHEEL_KEY_ACTIONS[mode][action];
      return action === alone ? null : bindings[key];
    };
    return {
      alone,
      keys: {
        zoom: keyOf("zoom"),
        vertical: keyOf("vertical"),
        horizontal: keyOf("horizontal"),
      },
    };
  }, [alone, bindings, mode]);
}
