import type { BoardDetail, Card } from "@kanbranch/api-client";
import { RATING_KEYS, type RatingKey, rankByRating } from "@kanbranch/core";
import { parsedSort, type Sort, storedSort } from "@/components/list-order";
import { type CardOrder, cardOrder } from "./board-lanes";
import { cardRating } from "./card-levels";
import { type CardPlacement, changedPlacement, placementIn } from "./card-moves";

/**
 * What a column's cards can be sorted by: dates, levels (see core's `RATING_KEYS`), or `manual`,
 * the custom order, the board's own.
 */
export const LANE_SORT_KEYS = [
  "created",
  "modified",
  "priority",
  "complexity",
  "score",
  "manual",
] as const;
export type LaneSortKey = (typeof LANE_SORT_KEYS)[number];
export type LaneSort = Sort<LaneSortKey>;

export const LANE_SORT_LABELS: Readonly<Record<LaneSortKey, string>> = {
  created: "Creation date",
  modified: "Modification date",
  priority: "Priority",
  complexity: "Complexity",
  score: "Priority and complexity",
  manual: "Custom order",
};

/**
 * The order everyone shares, which drags change. A sort chosen after it goes highest first:
 * newest, most urgent, most complex, or best score.
 */
export const CUSTOM_ORDER: LaneSort = { key: "manual", order: "desc" };

/** Where this browser keeps the sorts the viewer chose for a board's columns. */
export function laneSortsKey(boardId: string): string {
  return `kanbranch-lane-sorts-${boardId}`;
}

/** The sorts the viewer chose, by column id. Other columns show the custom order. */
export type LaneSorts = Readonly<Record<string, LaneSort>>;

export function laneSortOf(sorts: LaneSorts, columnId: string): LaneSort {
  return sorts[columnId] ?? CUSTOM_ORDER;
}

/** Whether a column sorted this way shows something else than its custom order. */
export function isSorted(sort: LaneSort): boolean {
  return sort.key !== "manual";
}

/**
 * The sorts with one column's changed. Columns that are no longer among `columnIds`, such as
 * deleted ones, are forgotten.
 */
export function withLaneSort(
  sorts: LaneSorts,
  columnIds: readonly string[],
  columnId: string,
  sort: LaneSort,
): LaneSorts {
  const kept = Object.entries(sorts).filter(([id]) => id !== columnId && columnIds.includes(id));
  return Object.fromEntries(isSorted(sort) ? [...kept, [columnId, sort]] : kept);
}

/**
 * `order` with each sorted column's cards in its sort's order. Cards that compare equal keep
 * their order in `order`.
 *
 * @throws Error if a sorted column in `order` names a card that is not on the board.
 */
export function shownOrder(board: BoardDetail, order: CardOrder, sorts: LaneSorts): CardOrder {
  return Object.fromEntries(
    Object.entries(order).map(([columnId, ids]) => [
      columnId,
      sortedCardIds(board, ids, laneSortOf(sorts, columnId)),
    ]),
  );
}

/**
 * The cards of `board` with `ids`, in the order `sort` puts them: as they are for the `manual`
 * order. Cards that compare equal keep their order in `ids`.
 *
 * @throws Error if `sort` compares a card that is not on the board.
 */
export function sortedCardIds(
  board: BoardDetail,
  ids: readonly string[],
  { key, order: direction }: LaneSort,
): string[] {
  const cardsById = new Map(board.cards.map((card) => [card.id, card]));

  function cardById(id: string): Card {
    const card = cardsById.get(id);
    if (card === undefined) {
      throw new Error(`Card ${id} is not on board ${board.id}.`);
    }
    return card;
  }

  if (key === "manual") {
    return [...ids];
  }
  if (isRatingKey(key)) {
    return rankByRating(ids, key, direction, (id) => cardRating(board, cardById(id)));
  }
  const sign = direction === "asc" ? 1 : -1;
  return ids.toSorted(
    (first, second) => sign * compareDates(key, cardById(first), cardById(second)),
  );
}

function isRatingKey(key: LaneSortKey): key is RatingKey {
  return RATING_KEYS.some((ratingKey) => ratingKey === key);
}

function compareDates(key: "created" | "modified", first: Card, second: Card): number {
  switch (key) {
    case "created":
      return Date.parse(first.createdAt) - Date.parse(second.createdAt);
    case "modified":
      return Date.parse(first.updatedAt) - Date.parse(second.updatedAt);
  }
}

/**
 * What a drop does: move the card, or rearrange the sorted column it was dragged in, which makes
 * the order shown there its custom order.
 */
export type CardDrop =
  | { readonly kind: "move"; readonly placement: CardPlacement }
  | { readonly kind: "arrange"; readonly cardId: string; readonly columnId: string };

/**
 * What a drop that leaves `cardId` where `order`, as the lanes show it, has it does, or undefined
 * when nothing changes. A sorted column takes cards from other columns last in its custom order,
 * where its sort doesn't show them, and rearranges its own when one is dropped elsewhere than its
 * sort puts it.
 *
 * @throws Error if no column of `order` or of the board holds the card.
 */
export function droppedCard(
  board: BoardDetail,
  order: CardOrder,
  cardId: string,
  sorts: LaneSorts,
): CardDrop | undefined {
  const dropped = placementIn(order, cardId);
  const { columnId } = dropped;
  if (!isSorted(laneSortOf(sorts, columnId))) {
    const placement = changedPlacement(board, order, cardId);
    return placement === undefined ? undefined : { kind: "move", placement };
  }
  if (placementIn(cardOrder(board), cardId).columnId !== columnId) {
    return { kind: "move", placement: { ...dropped, beforeId: undefined } };
  }
  const sorted = shownOrder(board, cardOrder(board), sorts)[columnId] ?? [];
  const shown = order[columnId] ?? [];
  const unchanged = sorted.length === shown.length && sorted.every((id, i) => shown[i] === id);
  return unchanged ? undefined : { kind: "arrange", cardId, columnId };
}

/** The sorts as `localStorage` keeps them: JSON, e.g. `{"<column id>":"created-desc"}`. */
export function storedLaneSorts(sorts: LaneSorts): string {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(sorts).map(([columnId, sort]) => [columnId, storedSort(sort)]),
    ),
  );
}

/** The sorts `storedLaneSorts` wrote, with anything else left out. */
export function laneSortsFromStorage(stored: string | null): LaneSorts {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored ?? "{}");
  } catch {
    // Written by something else, or by hand: the columns go back to their custom order.
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(parsed).flatMap(([columnId, value]) => {
      const sort = typeof value === "string" ? parsedSort(value, LANE_SORT_KEYS) : undefined;
      return sort !== undefined && isSorted(sort) ? [[columnId, sort]] : [];
    }),
  );
}
