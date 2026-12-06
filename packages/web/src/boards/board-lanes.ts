import { type ColumnCategory, defaultUnlockCondition, referencedCards } from "@kanbranch/core";
import type { BoardDetail, Card, Column } from "@/api/types";

export interface CardTile {
  readonly card: Card;
  /** Cards the rule of a locked card mentions that are not done yet. Empty when unlocked. */
  readonly waitingOn: readonly Card[];
}

export interface Lane {
  readonly column: Column;
  /** In display order. */
  readonly tiles: readonly CardTile[];
}

/**
 * The board as lanes: its columns in display order, each with its cards in display order.
 *
 * @throws Error if a card sits in a column, or a rule mentions a card, that is not on the
 * board. The API never sends such a board.
 */
export function boardLanes(board: BoardDetail): Lane[] {
  const categoryOfColumn = new Map(board.columns.map((column) => [column.id, column.category]));
  const categoryOfCard = new Map<string, ColumnCategory>();
  for (const card of board.cards) {
    const category = categoryOfColumn.get(card.columnId);
    if (category === undefined) {
      throw new Error(
        `Card ${card.id} sits in column ${card.columnId}, which is not on the board.`,
      );
    }
    categoryOfCard.set(card.id, category);
  }

  const cardsById = new Map(board.cards.map((card) => [card.id, card]));
  const edgesByDependent = Map.groupBy(board.dependencies, (edge) => edge.dependentId);

  function waitingOn(card: Card): Card[] {
    if (!card.locked) {
      return [];
    }
    const prerequisites = (edgesByDependent.get(card.id) ?? []).map((edge) => edge.prerequisiteId);
    const rule = card.unlockCondition ?? defaultUnlockCondition(prerequisites);
    return [...referencedCards(rule)]
      .map((id) => {
        const mentioned = cardsById.get(id);
        if (mentioned === undefined) {
          throw new Error(`The rule of card ${card.id} mentions ${id}, which is not on the board.`);
        }
        return mentioned;
      })
      .filter((mentioned) => categoryOfCard.get(mentioned.id) !== "done");
  }

  const tilesByColumn = Map.groupBy(
    board.cards.map((card) => ({ card, waitingOn: waitingOn(card) })),
    (tile) => tile.card.columnId,
  );
  return board.columns.map((column) => ({ column, tiles: tilesByColumn.get(column.id) ?? [] }));
}
