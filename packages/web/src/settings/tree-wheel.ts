import { clearSetting, storeSetting, useStoredSetting } from "./stored-setting";

const TREE_WHEEL_STORAGE_KEY = "kanbranch-tree-wheel";

/** What the mouse wheel does in a board's tree. */
export type TreeWheel = "zoom" | "scroll";

export const TREE_WHEELS: readonly TreeWheel[] = ["zoom", "scroll"];
export const DEFAULT_TREE_WHEEL: TreeWheel = "zoom";

/** Changes what the wheel does in the tree, in every open tab at once. */
export function chooseTreeWheel(wheel: TreeWheel): void {
  storeSetting(TREE_WHEEL_STORAGE_KEY, wheel);
}

/** Goes back to the default, in every open tab at once. */
export function resetTreeWheel(): void {
  clearSetting(TREE_WHEEL_STORAGE_KEY);
}

/** What the wheel does in the tree in this browser, as mice differ between devices. */
export function useTreeWheel(): TreeWheel {
  const stored = useStoredSetting(TREE_WHEEL_STORAGE_KEY);
  return TREE_WHEELS.find((wheel) => wheel === stored) ?? DEFAULT_TREE_WHEEL;
}
