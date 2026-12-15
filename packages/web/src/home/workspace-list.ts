import { arrayMove } from "@dnd-kit/helpers";
import type { Board, Workspace } from "@kanbranch/api-client";

/** `manual` is the order the viewer dragged the workspaces into. */
export const SORT_KEYS = ["created", "modified", "name", "manual"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_ORDERS = ["asc", "desc"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/** How the home page orders workspaces. */
export interface WorkspaceSort {
  readonly key: SortKey;
  /** Makes no difference to the `manual` order. */
  readonly order: SortOrder;
}

/** The latest change first. */
export const DEFAULT_SORT: WorkspaceSort = { key: "modified", order: "desc" };

/**
 * The workspaces whose name, or one of whose boards' names, holds `query`, ignoring case. An
 * empty query keeps them all; boards not loaded yet match nothing.
 */
export function filterWorkspaces(
  workspaces: readonly Workspace[],
  boardsOf: (workspaceId: string) => readonly Pick<Board, "name">[] | undefined,
  query: string,
): Workspace[] {
  const wanted = query.trim().toLocaleLowerCase();
  if (wanted === "") {
    return [...workspaces];
  }
  const matches = (name: string) => name.toLocaleLowerCase().includes(wanted);
  return workspaces.filter(
    (workspace) =>
      matches(workspace.name) || (boardsOf(workspace.id) ?? []).some(({ name }) => matches(name)),
  );
}

/**
 * The workspaces in `sort`'s order. Equal dates fall back to the names, A to Z.
 *
 * @param manualOrder The workspace ids as the viewer dragged them, for the `manual` order.
 *   Workspaces it lacks, such as new ones, come last, in the default order.
 */
export function sortWorkspaces(
  workspaces: readonly Workspace[],
  { key, order }: WorkspaceSort,
  manualOrder: readonly string[] = [],
): Workspace[] {
  if (key === "manual") {
    const places = new Map(manualOrder.map((id, place) => [id, place]));
    const placeOf = ({ id }: Workspace) => places.get(id) ?? manualOrder.length;
    return sortWorkspaces(workspaces, DEFAULT_SORT).sort(
      (first, second) => placeOf(first) - placeOf(second),
    );
  }
  const direction = order === "asc" ? 1 : -1;
  return [...workspaces].sort(
    (first, second) =>
      direction * compareBy(key, first, second) || compareNames(first.name, second.name),
  );
}

/** The workspaces whose ids are in `pinned`, then the others, each in the order they came. */
export function pinnedFirst(
  workspaces: readonly Workspace[],
  pinned: readonly string[],
): Workspace[] {
  return [
    ...workspaces.filter(({ id }) => pinned.includes(id)),
    ...workspaces.filter(({ id }) => !pinned.includes(id)),
  ];
}

/**
 * The order of all the workspaces after one was dragged.
 *
 * @param ids Every workspace, in the order before the drag.
 * @param shown The ones on the page, in the same order. Those a search leaves out keep their
 *   places.
 * @param from Where in `shown` the dragged workspace was.
 * @param to Where in `shown` it was dropped.
 */
export function orderAfterDrag(
  ids: readonly string[],
  shown: readonly string[],
  from: number,
  to: number,
): string[] {
  const moved = arrayMove([...shown], from, to);
  const places = new Map(shown.map((id, place) => [id, place]));
  return ids.map((id) => moved[places.get(id) ?? -1] ?? id);
}

function compareBy(key: Exclude<SortKey, "manual">, first: Workspace, second: Workspace): number {
  switch (key) {
    case "created":
      return Date.parse(first.createdAt) - Date.parse(second.createdAt);
    case "modified":
      return Date.parse(first.updatedAt) - Date.parse(second.updatedAt);
    case "name":
      return compareNames(first.name, second.name);
  }
}

function compareNames(first: string, second: string): number {
  return first.localeCompare(second, undefined, { sensitivity: "base" });
}

/** A sort as `localStorage` keeps it, e.g. `modified-desc`. */
export function storedSort({ key, order }: WorkspaceSort): string {
  return `${key}-${order}`;
}

/** The sort `storedSort` wrote, or the default for anything else. */
export function sortFromStorage(stored: string | null): WorkspaceSort {
  const [key, order] = stored?.split("-") ?? [];
  const knownKey = SORT_KEYS.find((candidate) => candidate === key);
  const knownOrder = SORT_ORDERS.find((candidate) => candidate === order);
  return knownKey && knownOrder ? { key: knownKey, order: knownOrder } : DEFAULT_SORT;
}

/** Workspace ids as `localStorage` keeps them. */
export function storedIds(ids: readonly string[]): string {
  return ids.join(",");
}

/** The ids `storedIds` wrote, or none when nothing is stored. */
export function idsFromStorage(stored: string | null): readonly string[] {
  return stored?.split(",").filter((id) => id !== "") ?? [];
}
