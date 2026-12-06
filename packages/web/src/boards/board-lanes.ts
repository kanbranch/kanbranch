import { type ColumnCategory, defaultUnlockCondition, referencedCards } from "@kanbranch/core";
import type { BoardDetail, Card, Column } from "@/api/types";

/** Card ids by column id, each list in display order. Every column has an entry. */
export type CardOrder = Record<string, string[]>;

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
 * The category of a column on the board.
 *
 * @throws Error if the column is not on the board.
 */
export function categoryOfColumn(board: BoardDetail, columnId: string): ColumnCategory {
  const column = board.columns.find((candidate) => candidate.id === columnId);
  if (column === undefined) {
    throw new Error(`Column ${columnId} is not on board ${board.id}.`);
  }
  return column.category;
}

/** A card's title for messages, or a stand-in when the card is gone, e.g. deleted meanwhile. */
export function titleOf(board: BoardDetail, cardId: string): string {
  return board.cards.find((card) => card.id === cardId)?.title ?? "A deleted card";
}

/**
 * The board's cards by column, as the API ordered them.
 *
 * @throws Error if a card sits in a column that is not on the board. The API never sends one.
 */
export function cardOrder(board: BoardDetail): CardOrder {
  const order: CardOrder = Object.fromEntries(board.columns.map((column) => [column.id, []]));
  for (const card of board.cards) {
    const ids = order[card.columnId];
    if (ids === undefined) {
      throw new Error(
        `Card ${card.id} sits in column ${card.columnId}, which is not on the board.`,
      );
    }
    ids.push(card.id);
  }
  return order;
}

/**
 * The board as lanes: its columns in display order, each with its cards in `order`.
 *
 * `order` defaults to the board's own; a drag passes the order it is previewing.
 *
 * @throws Error if `order` or a rule names a card that is not on the board.
 */
export function boardLanes(board: BoardDetail, order: CardOrder = cardOrder(board)): Lane[] {
  const cardsById = new Map(board.cards.map((card) => [card.id, card]));
  const edgesByDependent = Map.groupBy(board.dependencies, (edge) => edge.dependentId);

  function cardById(id: string): Card {
    const card = cardsById.get(id);
    if (card === undefined) {
      throw new Error(`Card ${id} is not on board ${board.id}.`);
    }
    return card;
  }

  function waitingOn(card: Card): Card[] {
    if (!card.locked) {
      return [];
    }
    const prerequisites = (edgesByDependent.get(card.id) ?? []).map((edge) => edge.prerequisiteId);
    const rule = card.unlockCondition ?? defaultUnlockCondition(prerequisites);
    return [...referencedCards(rule)]
      .map(cardById)
      .filter((mentioned) => categoryOfColumn(board, mentioned.columnId) !== "done");
  }

  return board.columns.map((column) => ({
    column,
    tiles: (order[column.id] ?? []).map((id) => {
      const card = cardById(id);
      return { card, waitingOn: waitingOn(card) };
    }),
  }));
}
