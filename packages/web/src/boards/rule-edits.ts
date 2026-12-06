import type { BoardDetail, UnlockCondition } from "@kanbranch/api-client";
import { withLocks } from "./board-locks";

/** A new unlock rule for a card. */
export interface RuleChange {
  readonly cardId: string;
  /** Null goes back to the default rule: every prerequisite done. */
  readonly rule: UnlockCondition | null;
}

/**
 * The board after `change`, with locks recomputed the way the API will.
 *
 * @throws Error if the card is not on the board.
 */
export function withUnlockRule(board: BoardDetail, change: RuleChange): BoardDetail {
  if (!board.cards.some((card) => card.id === change.cardId)) {
    throw new Error(`Card ${change.cardId} is not on board ${board.id}.`);
  }
  const cards = board.cards.map((card) =>
    card.id === change.cardId ? { ...card, unlockCondition: change.rule } : card,
  );
  return withLocks({ ...board, cards });
}
