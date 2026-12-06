import { findLockedCards, judgeMove, type MoveVerdict } from "@kanbranch/core";
import type { BoardDetail } from "@/api/types";
import { type CardOrder, cardOrder, categoryOfColumn } from "./board-lanes";

/** Where a card goes, as the move endpoint takes it. */
export interface CardPlacement {
  readonly cardId: string;
  readonly columnId: string;
  /** The sibling it goes right before; undefined puts it last. */
  readonly beforeId: string | undefined;
}

/**
 * Where `cardId` sits in `order`.
 *
 * @throws Error if no column holds the card.
 */
export function placementIn(order: CardOrder, cardId: string): CardPlacement {
  for (const [columnId, ids] of Object.entries(order)) {
    const index = ids.indexOf(cardId);
    if (index !== -1) {
      return { cardId, columnId, beforeId: ids[index + 1] };
    }
  }
  throw new Error(`Card ${cardId} is in no column.`);
}

/** Where `order` puts `cardId`, or undefined when that is where the board already has it. */
export function changedPlacement(
  board: BoardDetail,
  order: CardOrder,
  cardId: string,
): CardPlacement | undefined {
  const current = placementIn(cardOrder(board), cardId);
  const next = placementIn(order, cardId);
  const unchanged = current.columnId === next.columnId && current.beforeId === next.beforeId;
  return unchanged ? undefined : next;
}

/**
 * What the board's lock policy says about moving `cardId` into `columnId`, judged the same
 * way the API judges it.
 *
 * @throws Error if the card or the column is not on the board.
 */
export function moveVerdict(board: BoardDetail, cardId: string, columnId: string): MoveVerdict {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (card === undefined) {
    throw new Error(`Card ${cardId} is not on board ${board.id}.`);
  }
  return judgeMove(
    {
      locked: card.locked,
      from: categoryOfColumn(board, card.columnId),
      to: categoryOfColumn(board, columnId),
    },
    board.lockPolicy,
  );
}

/**
 * The board after `placement`, with every card's lock state recomputed the way the API will.
 * Used to show a move before the API confirms it. Positions are left as they were; the next
 * fetch brings the real ones.
 *
 * @throws Error if the card or `beforeId` is not on the board.
 */
export function applyPlacement(board: BoardDetail, placement: CardPlacement): BoardDetail {
  const moving = board.cards.find((card) => card.id === placement.cardId);
  if (moving === undefined) {
    throw new Error(`Card ${placement.cardId} is not on board ${board.id}.`);
  }
  const others = board.cards.filter((card) => card.id !== placement.cardId);
  const insertAt =
    placement.beforeId === undefined
      ? others.length
      : others.findIndex((card) => card.id === placement.beforeId);
  if (insertAt === -1) {
    throw new Error(`Card ${placement.beforeId} is not on board ${board.id}.`);
  }
  const cards = others.toSpliced(insertAt, 0, { ...moving, columnId: placement.columnId });

  const locked = findLockedCards({
    cards: cards.map((card) => ({
      id: card.id,
      category: categoryOfColumn(board, card.columnId),
      unlockCondition: card.unlockCondition ?? undefined,
    })),
    dependencies: board.dependencies.map((edge) => ({
      prerequisite: edge.prerequisiteId,
      dependent: edge.dependentId,
    })),
  });
  return { ...board, cards: cards.map((card) => ({ ...card, locked: locked.has(card.id) })) };
}
