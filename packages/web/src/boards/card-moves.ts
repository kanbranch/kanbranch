import type { BoardDetail, Card } from "@kanbranch/api-client";
import { advancesCategory, judgeMove, type MoveVerdict } from "@kanbranch/core";
import { type CardOrder, cardOrder, categoryOfColumn } from "./board-lanes";
import { withLocks } from "./board-locks";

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

export function hasCard(board: BoardDetail, cardId: string): boolean {
  return board.cards.some((card) => card.id === cardId);
}

/**
 * `current`, the latest board's order, with `cardId` where a drag has it in `order`, so the drag
 * goes on when the board changes under it: in the same column, right below the same card, or
 * below the nearest one above that is still there. It is `current` itself when the card or the
 * column is gone from it.
 */
export function withDragged(current: CardOrder, order: CardOrder, cardId: string): CardOrder {
  const [columnId, dragged] =
    Object.entries(order).find(([, cardIds]) => cardIds.includes(cardId)) ?? [];
  const onBoard = Object.values(current).some((cardIds) => cardIds.includes(cardId));
  if (columnId === undefined || current[columnId] === undefined || !onBoard) {
    return current;
  }
  const others = Object.fromEntries(
    Object.entries(current).map(([key, cardIds]) => [key, cardIds.filter((id) => id !== cardId)]),
  );
  const column = others[columnId] ?? [];
  const above = dragged?.slice(0, dragged.indexOf(cardId)).findLast((id) => column.includes(id));
  const index = above === undefined ? 0 : column.indexOf(above) + 1;
  return { ...others, [columnId]: column.toSpliced(index, 0, cardId) };
}

/**
 * Whether the lock policy lets `cardId` be dropped into `columnId`. A card someone deleted while
 * it was dragged breaks no rule: its drag is about to end.
 *
 * @throws Error if the column is not on the board.
 */
export function mayDropInto(board: BoardDetail, cardId: string, columnId: string): boolean {
  return !hasCard(board, cardId) || moveVerdict(board, cardId, columnId) !== "blocked";
}

/**
 * The columns the board's lock policy keeps `cardId` out of, as it is on `board`.
 *
 * @throws Error if the card is not on the board.
 */
export function closedColumns(board: BoardDetail, cardId: string): ReadonlySet<string> {
  return new Set(
    board.columns
      .filter(({ id }) => moveVerdict(board, cardId, id) === "blocked")
      .map(({ id }) => id),
  );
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
 * The board after `placement`, with every card's lock state recomputed the way the API will, and
 * the card changed now. Used to show a move before the API confirms it. Positions are left as
 * they were; the next fetch brings the real ones.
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
  const moved = { ...moving, columnId: placement.columnId, updatedAt: new Date().toISOString() };
  const cards = others.toSpliced(insertAt, 0, moved);
  return withLocks({ ...board, cards });
}

/**
 * The moves that take `cardIds` into `columnId` together, one after the other, or undefined when
 * the board's lock policy refuses one. Cards there already stay. Those moving forward go after
 * the cards they require, which may unlock them, and those moving back before, so undoing the
 * moves, last first, meets no lock either.
 */
export function movesTogether(
  board: BoardDetail,
  cardIds: readonly string[],
  columnId: string,
): CardPlacement[] | undefined {
  const wanted = new Set(cardIds);
  const to = categoryOfColumn(board, columnId);
  const moving = prerequisitesFirst(board).filter(
    (card) => wanted.has(card.id) && card.columnId !== columnId,
  );
  const advances = (card: Card) => advancesCategory(categoryOfColumn(board, card.columnId), to);
  const inOrder = [
    ...moving.filter(advances),
    ...moving.filter((card) => !advances(card)).toReversed(),
  ];
  const placements: CardPlacement[] = [];
  let current = board;
  for (const { id: cardId } of inOrder) {
    if (moveVerdict(current, cardId, columnId) === "blocked") {
      return undefined;
    }
    const placement = { cardId, columnId, beforeId: undefined };
    placements.push(placement);
    current = applyPlacement(current, placement);
  }
  return placements;
}

/** The board's cards, each after those it requires. */
function prerequisitesFirst({ cards, dependencies }: BoardDetail): Card[] {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const required = Map.groupBy(dependencies, ({ dependentId }) => dependentId);
  const ordered = new Set<Card>();
  function put(card: Card): void {
    if (ordered.has(card)) {
      return;
    }
    for (const { prerequisiteId } of required.get(card.id) ?? []) {
      const prerequisite = byId.get(prerequisiteId);
      if (prerequisite !== undefined) {
        put(prerequisite);
      }
    }
    ordered.add(card);
  }
  cards.forEach(put);
  return [...ordered];
}

/** A column's cards in a new custom order, as the card order endpoint takes it. */
export interface ColumnArrangement {
  readonly columnId: string;
  /** Its cards, first to last. Cards it leaves out go after them, in their order. */
  readonly cardIds: readonly string[];
}

/**
 * The board with a column's cards in the order `arrangement` gives, as the API will put them.
 * Used to show it before the API confirms it. Positions and dates are left as they were.
 */
export function withArrangement(board: BoardDetail, arrangement: ColumnArrangement): BoardDetail {
  const { columnId, cardIds } = arrangement;
  const rank = (cardId: string) => {
    const index = cardIds.indexOf(cardId);
    return index === -1 ? cardIds.length : index;
  };
  const arranged = board.cards
    .filter((card) => card.columnId === columnId)
    .toSorted((first, second) => rank(first.id) - rank(second.id))
    .values();
  const cards = board.cards.map((card) =>
    card.columnId === columnId ? (arranged.next().value ?? card) : card,
  );
  return { ...board, cards };
}
