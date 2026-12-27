import type { BoardDetail, SavedTree, TreeGroup } from "@kanbranch/api-client";
import { COLUMN_CATEGORIES, LEVEL_COLORS } from "@kanbranch/core";
import type { AccountPreference } from "@/preferences/preferences";
import { isArranged, type TreeSpots } from "./tree-spots";

/**
 * What the viewer's own arrangement of a board's tree has besides the places of its cards, which
 * come with the board.
 */
export interface OwnTree {
  /** The named boxes around its cards. */
  readonly groups: readonly TreeGroup[];
  /** The saved arrangement it was opened from or saved as, or null. It may be deleted since. */
  readonly savedId: string | null;
}

export const EMPTY_OWN_TREE: OwnTree = { groups: [], savedId: null };

/** Where the viewer's account keeps their own arrangement of the tree of `boardId`. */
export function ownTreePreference(boardId: string): AccountPreference {
  return { owner: { kind: "board", boardId }, name: "tree-own" };
}

export function storedOwnTree({ groups, savedId }: OwnTree): string {
  return JSON.stringify({ groups, savedId });
}

/** The arrangement kept as `stored`, leaving out what it can't read. */
export function ownTreeFromStorage(stored: string | null): OwnTree {
  try {
    const parsed: unknown = JSON.parse(stored ?? "null");
    if (typeof parsed !== "object" || parsed === null) {
      return EMPTY_OWN_TREE;
    }
    const groups = "groups" in parsed && Array.isArray(parsed.groups) ? parsed.groups : [];
    const savedId = "savedId" in parsed ? parsed.savedId : null;
    return {
      groups: groups.filter(isTreeGroup),
      savedId: typeof savedId === "string" ? savedId : null,
    };
  } catch {
    return EMPTY_OWN_TREE;
  }
}

function isTreeGroup(value: unknown): value is TreeGroup {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "name" in value &&
    typeof value.name === "string" &&
    ["x", "y", "width", "height"].every((key) =>
      Number.isFinite((value as Record<string, unknown>)[key]),
    ) &&
    (!("locked" in value) || typeof value.locked === "boolean") &&
    (!("category" in value) || COLUMN_CATEGORIES.some((known) => known === value.category)) &&
    (!("colors" in value) ||
      (Array.isArray(value.colors) &&
        value.colors.every((color) => LEVEL_COLORS.some((known) => known === color))))
  );
}

/** Whether two trees have the same groups, whatever their order. */
export function sameGroups(one: readonly TreeGroup[], other: readonly TreeGroup[]): boolean {
  return (
    one.length === other.length &&
    one.every((group) => {
      const match = other.find(({ id }) => id === group.id);
      return (
        match?.name === group.name &&
        match.x === group.x &&
        match.y === group.y &&
        match.width === group.width &&
        match.height === group.height &&
        match.category === group.category &&
        (match.locked ?? false) === (group.locked ?? false) &&
        (match.colors ?? []).join() === (group.colors ?? []).join()
      );
    })
  );
}

/** The spots that put the cards of `board` where `saved` has them. Those it doesn't know get none. */
export function spotsFrom(board: BoardDetail, saved: SavedTree): TreeSpots {
  return Object.fromEntries(board.cards.map(({ id }) => [id, saved.spots[id] ?? null]));
}

/** Whether the viewer's own arrangement of `board`, with `groups`, is just as `saved` keeps it. */
export function isAsSaved(
  board: BoardDetail,
  groups: readonly TreeGroup[],
  saved: SavedTree,
): boolean {
  return (
    sameGroups(groups, saved.groups) &&
    board.cards.every(({ id, treeSpot }) => {
      const spot = saved.spots[id];
      return spot?.x === treeSpot?.x && spot?.y === treeSpot?.y;
    })
  );
}

/** Whether replacing the viewer's own arrangement of `board` loses something no `savedTrees` keeps. */
export function hasUnsavedTree(
  board: BoardDetail,
  groups: readonly TreeGroup[],
  savedTrees: readonly SavedTree[],
): boolean {
  return (
    (isArranged(board) || groups.length > 0) &&
    !savedTrees.some((saved) => isAsSaved(board, groups, saved))
  );
}
