import {
  type BoardDetail,
  type Card,
  toApiCondition,
  type UnlockCondition,
} from "@kanbranch/api-client";
import { defaultUnlockCondition } from "@kanbranch/core";

/** Ids of the cards `cardId` requires, in the order the board lists its cards. */
export function prerequisiteIdsOf(board: BoardDetail, cardId: string): string[] {
  const ids = new Set(
    board.dependencies
      .filter((edge) => edge.dependentId === cardId)
      .map((edge) => edge.prerequisiteId),
  );
  return board.cards.filter((card) => ids.has(card.id)).map((card) => card.id);
}

/** The rule deciding when `card` unlocks: its own, or the default over its prerequisites. */
export function effectiveRule(board: BoardDetail, card: Card): UnlockCondition {
  return (
    card.unlockCondition ??
    toApiCondition(defaultUnlockCondition(prerequisiteIdsOf(board, card.id)))
  );
}
