import type { ColumnCategory } from "@kanbranch/core";
import type { BoardDetail, Card, Column } from "@/api/types";
import { type RuleTextContext, waitingOnText } from "./rule-text";
import { effectiveRule } from "./unlock-rules";

/** Card ids by column id, each list in display order. Every column has an entry. */
export type CardOrder = Record<string, string[]>;

export interface CardTile {
  readonly card: Card;
  /** What a locked card's rule still waits on, in words. Undefined when unlocked. */
  readonly waitingOn: string | undefined;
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
 * What rule texts need to know about the board's cards. A card that is gone, for example
 * deleted while a rule was being edited, counts as not done.
 */
export function ruleContextOf(board: BoardDetail): RuleTextContext {
  const cardsById = new Map(board.cards.map((card) => [card.id, card]));
  return {
    isDone: (cardId) => {
      const card = cardsById.get(cardId);
      return card !== undefined && categoryOfColumn(board, card.columnId) === "done";
    },
    titleOf: (cardId) => titleOf(board, cardId),
  };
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
  const ruleContext = ruleContextOf(board);

  function cardById(id: string): Card {
    const card = cardsById.get(id);
    if (card === undefined) {
      throw new Error(`Card ${id} is not on board ${board.id}.`);
    }
    return card;
  }

  function waitingOn(card: Card): string | undefined {
    return card.locked ? waitingOnText(effectiveRule(board, card), ruleContext) : undefined;
  }

  return board.columns.map((column) => ({
    column,
    tiles: (order[column.id] ?? []).map((id) => {
      const card = cardById(id);
      return { card, waitingOn: waitingOn(card) };
    }),
  }));
}
