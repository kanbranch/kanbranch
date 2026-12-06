import type { BoardDetail } from "@kanbranch/api-client";
import { findLockedCards } from "@kanbranch/core";
import { categoryOfColumn } from "./board-lanes";

/**
 * The board with every card's `locked` recomputed by core, the way the API computes it.
 * Used to show a change before the API confirms it.
 *
 * @throws Error if a card sits in a column that is not on the board.
 */
export function withLocks(board: BoardDetail): BoardDetail {
  const locked = findLockedCards({
    cards: board.cards.map((card) => ({
      id: card.id,
      category: categoryOfColumn(board, card.columnId),
      unlockCondition: card.unlockCondition ?? undefined,
    })),
    dependencies: board.dependencies.map((edge) => ({
      prerequisite: edge.prerequisiteId,
      dependent: edge.dependentId,
    })),
  });
  return { ...board, cards: board.cards.map((card) => ({ ...card, locked: locked.has(card.id) })) };
}
