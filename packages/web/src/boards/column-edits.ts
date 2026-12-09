import type { BoardDetail, Column } from "@kanbranch/api-client";
import { COLUMN_CATEGORIES, type ColumnCategory } from "@kanbranch/core";
import { withLocks } from "./board-locks";

/** A column's settings as the column form edits them. */
export interface ColumnSettings {
  readonly name: string;
  readonly category: ColumnCategory;
}

/** What a column update sends: only the settings that change. */
export type ColumnChanges = Partial<ColumnSettings>;

/** A new column and where it goes: right before `beforeId`, or last when that is undefined. */
export interface NewColumn extends ColumnSettings {
  readonly beforeId: string | undefined;
}

/** Where a column moves to, as the move endpoint takes it. */
export interface ColumnPlacement {
  readonly columnId: string;
  readonly beforeId: string | undefined;
}

/** Stands in for a new column's id until the API answers with the real one. */
export const PENDING_COLUMN_ID = "pending-column";

/** Each category in words for people. */
export const CATEGORY_TEXT: Readonly<Record<ColumnCategory, { label: string; detail: string }>> = {
  not_started: { label: "Not started", detail: "Cards here haven't begun." },
  active: { label: "In progress", detail: "Cards here are being worked on." },
  done: {
    label: "Done",
    detail: "Cards here count as done, which unlocks the cards waiting on them.",
  },
};

/**
 * Where a new column of `category` fits: before the first column of a later category, so a
 * new "Review" column lands ahead of "Done". Undefined puts it last.
 */
export function defaultBeforeId(board: BoardDetail, category: ColumnCategory): string | undefined {
  const rank = COLUMN_CATEGORIES.indexOf(category);
  return board.columns.find((column) => COLUMN_CATEGORIES.indexOf(column.category) > rank)?.id;
}

/**
 * The settings in `draft` that differ from `column`'s, with the name trimmed as the API stores
 * it, or undefined when nothing changes, since the API refuses empty updates.
 */
export function columnChanges(column: Column, draft: ColumnSettings): ColumnChanges | undefined {
  const name = draft.name.trim();
  const changes: ColumnChanges = {
    ...(name !== column.name && { name }),
    ...(draft.category !== column.category && { category: draft.category }),
  };
  return Object.keys(changes).length === 0 ? undefined : changes;
}

/**
 * Where `columnId` goes to move one place left or right, or undefined at that end of the board.
 *
 * @throws Error if the column is not on the board.
 */
export function neighborPlacement(
  board: BoardDetail,
  columnId: string,
  direction: "left" | "right",
): ColumnPlacement | undefined {
  const index = indexOfColumn(board, columnId);
  const columns = board.columns;
  if (direction === "left") {
    const left = columns[index - 1];
    return left === undefined ? undefined : { columnId, beforeId: left.id };
  }
  if (index === columns.length - 1) {
    return undefined;
  }
  return { columnId, beforeId: columns[index + 2]?.id };
}

/** The board with `column` added where `beforeId` says, as the API will add it. */
export function withColumnAdded(
  board: BoardDetail,
  column: Column,
  beforeId: string | undefined,
): BoardDetail {
  return { ...board, columns: insertBefore(board.columns, column, beforeId) };
}

/**
 * The board after `placement`, as the API will order it.
 *
 * @throws Error if the column is not on the board.
 */
export function withColumnMoved(board: BoardDetail, placement: ColumnPlacement): BoardDetail {
  const column = columnOf(board, placement.columnId);
  const others = board.columns.filter((candidate) => candidate.id !== placement.columnId);
  return { ...board, columns: insertBefore(others, column, placement.beforeId) };
}

/**
 * The board after changing a column, with locks recomputed: a new category changes which
 * cards count as done.
 *
 * @throws Error if a card sits in a column that is not on the board.
 */
export function withColumnChanged(
  board: BoardDetail,
  columnId: string,
  changes: ColumnChanges,
): BoardDetail {
  const columns = board.columns.map((column) =>
    column.id === columnId ? { ...column, ...changes } : column,
  );
  return withLocks({ ...board, columns });
}

/** The board without the column `columnId`. The API only deletes empty columns. */
export function withoutColumn(board: BoardDetail, columnId: string): BoardDetail {
  return { ...board, columns: board.columns.filter((column) => column.id !== columnId) };
}

/** A placeholder for a column the API is still creating, to show it at once. */
export function pendingColumn(board: BoardDetail, settings: ColumnSettings): Column {
  const now = new Date().toISOString();
  return {
    id: PENDING_COLUMN_ID,
    boardId: board.id,
    name: settings.name.trim(),
    category: settings.category,
    position: "",
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * The column `columnId` of the board.
 *
 * @throws Error if the column is not on the board.
 */
export function columnOf(board: BoardDetail, columnId: string): Column {
  const column = board.columns.find((candidate) => candidate.id === columnId);
  if (column === undefined) {
    throw new Error(`Column ${columnId} is not on board ${board.id}.`);
  }
  return column;
}

function indexOfColumn(board: BoardDetail, columnId: string): number {
  const index = board.columns.findIndex((column) => column.id === columnId);
  if (index === -1) {
    throw new Error(`Column ${columnId} is not on board ${board.id}.`);
  }
  return index;
}

function insertBefore(
  columns: readonly Column[],
  column: Column,
  beforeId: string | undefined,
): Column[] {
  const index = columns.findIndex((candidate) => candidate.id === beforeId);
  if (index === -1) {
    return [...columns, column];
  }
  return [...columns.slice(0, index), column, ...columns.slice(index)];
}
