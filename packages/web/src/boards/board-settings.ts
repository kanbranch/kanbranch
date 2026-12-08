import type { Board } from "@kanbranch/api-client";
import type { LockPolicy } from "@kanbranch/core";

/** A board's settings as the settings form edits them. */
export interface BoardSettings {
  readonly name: string;
  readonly lockPolicy: LockPolicy;
}

/** What a board update sends: only the settings that change. */
export type BoardChanges = Partial<BoardSettings>;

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

/**
 * The settings in `draft` that differ from `board`'s, with the name trimmed as the API stores
 * it, or undefined when nothing changes, since the API refuses empty updates.
 */
export function boardChanges(board: Board, draft: BoardSettings): BoardChanges | undefined {
  const name = draft.name.trim();
  const changes: BoardChanges = {
    ...(name !== board.name && { name }),
    ...(draft.lockPolicy !== board.lockPolicy && { lockPolicy: draft.lockPolicy }),
  };
  return Object.keys(changes).length === 0 ? undefined : changes;
}
