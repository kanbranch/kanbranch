import { advancesCategory, type ColumnCategory } from "./column-category";

/**
 * What a board does when a locked card is moved toward `done`: `block` refuses the move,
 * `warn` lets it through and flags it.
 */
export const LOCK_POLICIES = ["block", "warn"] as const;

export type LockPolicy = (typeof LOCK_POLICIES)[number];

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

export const DEFAULT_LOCK_POLICY: LockPolicy = "block";

/** A card changing columns, as far as locks are concerned. */
export interface CardMove {
  readonly locked: boolean;
  readonly from: ColumnCategory;
  readonly to: ColumnCategory;
}

/** `warned` means allowed, but worth pointing out. */
export type MoveVerdict = "allowed" | "blocked" | "warned";

/**
 * Whether a board with `policy` lets `move` happen.
 *
 * Only a locked card moving to a later category is affected. Reordering, moving within a
 * category and moving back are always allowed, so a locked card can always be put back.
 */
export function judgeMove(move: CardMove, policy: LockPolicy): MoveVerdict {
  if (!move.locked || !advancesCategory(move.from, move.to)) {
    return "allowed";
  }
  switch (policy) {
    case "block":
      return "blocked";
    case "warn":
      return "warned";
    default: {
      const unhandled: never = policy;
      throw new Error(`Unhandled lock policy: ${String(unhandled)}`);
    }
  }
}
