import type { BoardDetail, Card, Column } from "@kanbranch/api-client";
import type { AccountPreference } from "@/preferences/preferences";
import type { HiddenCardLook } from "@/settings/tree-hidden-cards";

/** The columns whose cards a viewer hides in a board's tree, and how the tree shows those cards. */
export interface HiddenColumns {
  readonly ids: ReadonlySet<string>;
  readonly look: HiddenCardLook;
}

export const NO_COLUMNS: ReadonlySet<string> = new Set();
export const NO_HIDDEN_COLUMNS: HiddenColumns = { ids: NO_COLUMNS, look: "faint" };

/** Where the viewer's account keeps the columns they hide in the tree of `boardId`. */
export function hiddenColumnsPreference(boardId: string): AccountPreference {
  return { owner: { kind: "board", boardId }, name: "tree-hidden-columns" };
}

/** The ids kept as `stored`, a JSON list, or none when it is anything else. */
export function hiddenColumnIdsOf(stored: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(stored ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** What to keep for the hidden columns `ids`, the same whatever their order. */
export function storedHiddenColumns(ids: Iterable<string>): string {
  return JSON.stringify([...ids].toSorted());
}

/** Those of `columns` among `ids`, leaving out columns deleted since. */
export function hiddenOf(columns: readonly Column[], ids: readonly string[]): ReadonlySet<string> {
  const wanted = new Set(ids);
  return new Set(columns.flatMap(({ id }) => (wanted.has(id) ? [id] : [])));
}

/** `ids` with the column `columnId` hidden, or shown. */
export function withColumnHidden(
  ids: ReadonlySet<string>,
  columnId: string,
  hidden: boolean,
): ReadonlySet<string> {
  const next = new Set(ids);
  if (hidden) {
    next.add(columnId);
  } else {
    next.delete(columnId);
  }
  return next;
}

/** The columns whose cards the tree leaves out altogether, rather than showing them faint. */
export function leftOutColumns({ ids, look }: HiddenColumns): ReadonlySet<string> {
  return look === "gone" ? ids : NO_COLUMNS;
}

/** Whether the tree shows any card faint for its column. */
export function fadesHiddenCards({ ids, look }: HiddenColumns): boolean {
  return look === "faint" && ids.size > 0;
}

/** The cards of `board` in the columns `columnIds`. */
export function cardsIn(board: BoardDetail, columnIds: ReadonlySet<string>): Card[] {
  return columnIds.size === 0 ? [] : board.cards.filter(({ columnId }) => columnIds.has(columnId));
}

/** The board without the cards of the columns `columnIds`, nor their links. */
export function withoutColumns(board: BoardDetail, columnIds: ReadonlySet<string>): BoardDetail {
  if (columnIds.size === 0) {
    return board;
  }
  const cards = board.cards.filter(({ columnId }) => !columnIds.has(columnId));
  const shown = new Set(cards.map(({ id }) => id));
  return {
    ...board,
    cards,
    dependencies: board.dependencies.filter(
      ({ prerequisiteId, dependentId }) => shown.has(prerequisiteId) && shown.has(dependentId),
    ),
  };
}

/** What the bar's button says: what it does, or how many columns it hides. */
export function hiddenColumnsLabel(hidden: ReadonlySet<string>): string {
  if (hidden.size === 0) {
    return "Hide columns in the tree";
  }
  return hidden.size === 1
    ? "1 column hidden in the tree"
    : `${hidden.size} columns hidden in the tree`;
}
