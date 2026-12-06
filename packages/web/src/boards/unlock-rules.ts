import type { BoardDetail, Card, UnlockCondition } from "@kanbranch/api-client";
import { type UnlockCondition as CoreCondition, defaultUnlockCondition } from "@kanbranch/core";

/** A rule from core in the API's shape: the same data, but core's arrays are readonly. */
export function toApiCondition(condition: CoreCondition): UnlockCondition {
  switch (condition.type) {
    case "cardDone":
      return { type: "cardDone", card: condition.card };
    case "all":
    case "any":
      return { type: condition.type, conditions: condition.conditions.map(toApiCondition) };
    case "atLeast":
      return {
        type: "atLeast",
        count: condition.count,
        conditions: condition.conditions.map(toApiCondition),
      };
  }
}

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
