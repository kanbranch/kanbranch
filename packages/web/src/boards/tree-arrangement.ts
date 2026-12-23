import type { BoardDetail } from "@kanbranch/api-client";
import { CATEGORY_TEXT, COLUMN_CATEGORIES, type ColumnCategory } from "@kanbranch/core";
import type { AccountPreference } from "@/preferences/preferences";

/** What the tree's lanes group cards by. */
export const LANE_KINDS = ["column", "category"] as const;
export type LaneKind = (typeof LANE_KINDS)[number];

/**
 * How the viewer has a board's tree arranged: where they put its cards (`custom`), as its links
 * lay it out (`links`), or that cut into a lane for each column or category, top to bottom
 * (`lanes`).
 */
export type TreeArrangement =
  | { readonly kind: "custom" }
  | { readonly kind: "links" }
  | { readonly kind: "lanes"; readonly by: LaneKind };

export const CUSTOM_ARRANGEMENT: TreeArrangement = { kind: "custom" };

/** The arrangements the tree offers, in the order its menu lists them. */
export const TREE_ARRANGEMENTS: readonly TreeArrangement[] = [
  CUSTOM_ARRANGEMENT,
  { kind: "links" },
  ...LANE_KINDS.map((by) => ({ kind: "lanes", by }) as const),
];

const LANE_KIND_TEXT: Readonly<Record<LaneKind, string>> = {
  column: "column",
  category: "category",
};

/** Where the viewer's account keeps how they arrange the tree of `boardId`. */
export function treeArrangementPreference(boardId: string): AccountPreference {
  return { owner: { kind: "board", boardId }, name: "tree-arrangement" };
}

/** How `arrangement` is kept: its name, such as `custom` or `lanes-by-column`. */
export function storedArrangement(arrangement: TreeArrangement): string {
  return arrangement.kind === "lanes" ? `lanes-by-${arrangement.by}` : arrangement.kind;
}

/** The arrangement `stored` names, or custom, as before the viewer chose one. */
export function arrangementFromStorage(stored: string | null): TreeArrangement {
  return (
    TREE_ARRANGEMENTS.find((arrangement) => storedArrangement(arrangement) === stored) ??
    CUSTOM_ARRANGEMENT
  );
}

export function sameArrangement(one: TreeArrangement, other: TreeArrangement): boolean {
  return storedArrangement(one) === storedArrangement(other);
}

/** `arrangement` in words, as the tree's menu names it, e.g. "Lanes by column". */
export function arrangementText(arrangement: TreeArrangement): string {
  switch (arrangement.kind) {
    case "custom":
      return "Custom";
    case "links":
      return "By links";
    case "lanes":
      return `Lanes by ${LANE_KIND_TEXT[arrangement.by]}`;
  }
}

/** The lanes of a tree arranged in lanes, and the cards in each. */
export interface TreeLanes {
  /** Each lane's key, top to bottom: a column's id, or a category. */
  readonly order: readonly string[];
  /** The lane of each card, by card id. */
  readonly of: Readonly<Record<string, string>>;
}

/**
 * The lanes `board`'s cards go in by `by`: its columns in their order, or the categories in the
 * workflow's.
 */
export function lanesOf(board: BoardDetail, by: LaneKind): TreeLanes {
  const columns = new Map(board.columns.map((column) => [column.id, column]));
  const laneOf = (columnId: string) =>
    by === "column" ? columnId : (columns.get(columnId)?.category ?? "");
  return {
    order: by === "column" ? board.columns.map(({ id }) => id) : COLUMN_CATEGORIES,
    of: Object.fromEntries(board.cards.map((card) => [card.id, laneOf(card.columnId)])),
  };
}

/** What the lane `key` is called on `board`: its column's name, or its category's. */
export function laneName(board: BoardDetail, key: string): string {
  const column = board.columns.find(({ id }) => id === key);
  if (column !== undefined) {
    return column.name;
  }
  const category = COLUMN_CATEGORIES.find((candidate) => candidate === key);
  return category === undefined ? "" : CATEGORY_TEXT[category].label;
}

/** The category of the lane `key` on `board`: its column's, or the category itself. */
export function laneCategory(board: BoardDetail, key: string): ColumnCategory | undefined {
  return (
    board.columns.find(({ id }) => id === key)?.category ??
    COLUMN_CATEGORIES.find((candidate) => candidate === key)
  );
}
