import { arrayMove } from "@dnd-kit/helpers";

/** `manual` is the order the viewer dragged the items into. */
export const SORT_KEYS = ["created", "modified", "name", "manual"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_ORDERS = ["asc", "desc"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export const SORT_ORDER_LABELS: Readonly<Record<SortOrder, string>> = {
  asc: "Ascending",
  desc: "Descending",
};

/** How a list is ordered: by what, and which way. */
export interface Sort<Key extends string> {
  readonly key: Key;
  /** Makes no difference to the `manual` order. */
  readonly order: SortOrder;
}

/** How a list of workspaces or boards is ordered. */
export type ListSort = Sort<SortKey>;

/** The latest change first. */
export const DEFAULT_SORT: ListSort = { key: "modified", order: "desc" };

/** What lists sort by: a name, when it was made, and when it or anything in it last changed. */
export interface Listed {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly lastActivityAt: string;
}

/**
 * The items in `sort`'s order. Equal dates fall back to the names, A to Z.
 *
 * @param manualOrder The ids as the viewer dragged them, for the `manual` order. Items it
 *   lacks, such as new ones, come last, in the default order.
 */
export function sortItems<Item extends Listed>(
  items: readonly Item[],
  { key, order }: ListSort,
  manualOrder: readonly string[] = [],
): Item[] {
  if (key === "manual") {
    const places = new Map(manualOrder.map((id, place) => [id, place]));
    const placeOf = ({ id }: Item) => places.get(id) ?? manualOrder.length;
    return sortItems(items, DEFAULT_SORT).sort((first, second) => placeOf(first) - placeOf(second));
  }
  const direction = order === "asc" ? 1 : -1;
  return [...items].sort(
    (first, second) =>
      direction * compareBy(key, first, second) || compareNames(first.name, second.name),
  );
}

/** The items whose ids are in `pinned`, then the others, each in the order they came. */
export function pinnedFirst<Item extends Listed>(
  items: readonly Item[],
  pinned: readonly string[],
): Item[] {
  return [
    ...items.filter(({ id }) => pinned.includes(id)),
    ...items.filter(({ id }) => !pinned.includes(id)),
  ];
}

/**
 * The order of all the items after one was dragged.
 *
 * @param ids Every item, in the order before the drag.
 * @param shown The ones on the page, in the same order. Those a search leaves out keep their
 *   places.
 * @param from Where in `shown` the dragged item was.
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

function compareBy(key: Exclude<SortKey, "manual">, first: Listed, second: Listed): number {
  switch (key) {
    case "created":
      return Date.parse(first.createdAt) - Date.parse(second.createdAt);
    case "modified":
      return Date.parse(first.lastActivityAt) - Date.parse(second.lastActivityAt);
    case "name":
      return compareNames(first.name, second.name);
  }
}

function compareNames(first: string, second: string): number {
  return first.localeCompare(second, undefined, { sensitivity: "base" });
}

/** A sort as `localStorage` keeps it, e.g. `modified-desc`. */
export function storedSort({ key, order }: Sort<string>): string {
  return `${key}-${order}`;
}

/** The sort `storedSort` wrote, or the default for anything else. */
export function sortFromStorage(stored: string | null): ListSort {
  return parsedSort(stored, SORT_KEYS) ?? DEFAULT_SORT;
}

/** The sort `storedSort` wrote, or undefined when it isn't one by one of `keys`. */
export function parsedSort<Key extends string>(
  stored: string | null | undefined,
  keys: readonly Key[],
): Sort<Key> | undefined {
  const [key, order] = stored?.split("-") ?? [];
  const knownKey = keys.find((candidate) => candidate === key);
  const knownOrder = SORT_ORDERS.find((candidate) => candidate === order);
  return knownKey && knownOrder ? { key: knownKey, order: knownOrder } : undefined;
}

/** Ids as `localStorage` keeps them. */
export function storedIds(ids: readonly string[]): string {
  return ids.join(",");
}

/** The ids `storedIds` wrote, or none when nothing is stored. */
export function idsFromStorage(stored: string | null): readonly string[] {
  return stored?.split(",").filter((id) => id !== "") ?? [];
}
