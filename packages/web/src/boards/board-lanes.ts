import type { BoardDetail, Card, Column, Tag } from "@kanbranch/api-client";
import {
  blockingCards,
  type ColumnCategory,
  isConditionMet,
  type RuleTextContext,
  waitingOnText,
} from "@kanbranch/core";
import { tagsOf } from "@/tags/tags";
import { type CardLevel, cardLevels } from "./card-levels";
import { effectiveRule } from "./unlock-rules";

/** Card ids by column id, each list in display order. Every column has an entry. */
export type CardOrder = Record<string, string[]>;

/** A card and the column it is in. */
export interface PlacedCard {
  readonly card: Card;
  readonly column: Column;
}

/** What keeps a card locked. */
export interface Blockers {
  /** In the order its rule names them. */
  readonly cards: readonly PlacedCard[];
  /** What is enough to unlock it, in words, when it doesn't take all of `cards`. */
  readonly enough: string | undefined;
}

export interface CardTile {
  readonly card: Card;
  /** What a locked card's rule still waits on, in words. Undefined when unlocked. */
  readonly waitingOn: string | undefined;
  /** What keeps a locked card locked. Undefined when unlocked. */
  readonly blockers: Blockers | undefined;
  /** The levels it is rated with, priority first. */
  readonly levels: readonly CardLevel[];
  /** Its tags, by name. */
  readonly tags: readonly Tag[];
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

/** The card `cardId` with its column, or undefined when it is gone, e.g. deleted meanwhile. */
export function placedCard(board: BoardDetail, cardId: string): PlacedCard | undefined {
  const card = board.cards.find(({ id }) => id === cardId);
  const column = board.columns.find(({ id }) => id === card?.columnId);
  return card && column && { card, column };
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
 * What keeps `card` locked, or undefined when it isn't. A card that is gone counts as not done,
 * as in rule texts, but isn't listed.
 */
export function blockersOf(board: BoardDetail, card: Card): Blockers | undefined {
  if (!card.locked) {
    return undefined;
  }
  const rule = effectiveRule(board, card);

  const ids = [
    ...blockingCards(rule, {
      categoryOf: (cardId) => placedCard(board, cardId)?.column.category ?? "not_started",
    }),
  ];
  const takesAll = ids.every(
    (missing) =>
      !isConditionMet(rule, { categoryOf: (id) => (id === missing ? "not_started" : "done") }),
  );
  return {
    cards: ids.flatMap((cardId) => placedCard(board, cardId) ?? []),
    enough: takesAll ? undefined : waitingOnText(rule, ruleContextOf(board)),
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

/** What a board's cards show, by card id. */
export type CardTiles = ReadonlyMap<string, CardTile>;

/** What each of the board's cards shows, wherever a drag has them. */
export function cardTiles(board: BoardDetail): CardTiles {
  const ruleContext = ruleContextOf(board);
  return new Map(
    board.cards.map((card) => [
      card.id,
      {
        card,
        waitingOn: card.locked ? waitingOnText(effectiveRule(board, card), ruleContext) : undefined,
        blockers: blockersOf(board, card),
        levels: cardLevels(board, card),
        tags: tagsOf(board, card),
      },
    ]),
  );
}

/**
 * The board as lanes: its columns in display order, each with its cards in `order`.
 *
 * `order` defaults to the board's own; a drag passes the order it is previewing. The lanes hold
 * the very tiles of `tiles`, so cards given the same ones again need not render again.
 *
 * @throws Error if `order` names a card that is not among `tiles`.
 */
export function boardLanes(
  board: BoardDetail,
  order: CardOrder = cardOrder(board),
  tiles: CardTiles = cardTiles(board),
): Lane[] {
  function tileOf(id: string): CardTile {
    const tile = tiles.get(id);
    if (tile === undefined) {
      throw new Error(`Card ${id} is not on board ${board.id}.`);
    }
    return tile;
  }

  return board.columns.map((column) => ({
    column,
    tiles: (order[column.id] ?? []).map(tileOf),
  }));
}
