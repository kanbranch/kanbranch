import type { LockPolicy } from "@kanbranch/core";

/** What a board update sends: only the settings that change. */
export interface BoardChanges {
  readonly name?: string;
  readonly lockPolicy?: LockPolicy;
}

/** Each lock policy in words for people. */
export const LOCK_POLICY_TEXT: Readonly<Record<LockPolicy, { label: string; detail: string }>> = {
  block: {
    label: "Block",
    detail: "A locked card can't be started or finished until its prerequisites allow it.",
  },
  warn: {
    label: "Warn",
    detail: "A locked card can be started or finished anyway, with a warning.",
  },
};
