import type { View } from "@/components/list-controls";
import { parsedSort, SORT_ORDER_LABELS, type Sort, storedSort } from "@/components/list-order";
import type { AccountPreference } from "@/preferences/preferences";
import { LANE_SORT_LABELS, type LaneSort } from "./lane-sorts";

/** What the tree's lanes group cards by. */
export const LANE_KINDS = ["column", "category", "tag", "priority", "complexity"] as const;
export type LaneKind = (typeof LANE_KINDS)[number];

/**
 * What an automatic arrangement orders the cards of each column of links by, top to bottom: as
 * their links lay them out best (`links`), or as a kanban column sorts its cards.
 */
export const TREE_ORDER_KEYS = [
  "links",
  "created",
  "modified",
  "priority",
  "complexity",
  "score",
] as const;
export type TreeOrderKey = (typeof TREE_ORDER_KEYS)[number];
export type TreeOrder = Sort<TreeOrderKey>;

/** As the links lay the cards out. Another order chosen after it goes highest first. */
export const LINKS_ORDER: TreeOrder = { key: "links", order: "desc" };

export const TREE_ORDER_LABELS: Readonly<Record<TreeOrderKey, string>> = {
  ...LANE_SORT_LABELS,
  links: "Links",
};

/**
 * How the viewer has a board's tree arranged: where they put its cards (`custom`), as its links
 * lay it out (`links`), or that cut into lanes top to bottom, one for each column, category, set
 * of tags or level (`lanes`). The last two order the cards of each column of links as `order`
 * says, and put the cards without links in rows, or with `asList`, in the first column of links,
 * with the others that require none.
 */
export type TreeArrangement =
  | { readonly kind: "custom" }
  | { readonly kind: "links"; readonly order: TreeOrder; readonly asList?: true }
  | {
      readonly kind: "lanes";
      readonly by: LaneKind;
      readonly order: TreeOrder;
      readonly asList?: true;
    };

export type ArrangementName = Exclude<TreeArrangement["kind"], "lanes"> | `lanes-by-${LaneKind}`;

export const CUSTOM_ARRANGEMENT: TreeArrangement = { kind: "custom" };

/** The automatic arrangements, ordered by links, in the order the tree's menu lists them. */
export const AUTOMATIC_ARRANGEMENTS: readonly TreeArrangement[] = [
  { kind: "links", order: LINKS_ORDER },
  ...LANE_KINDS.map((by) => ({ kind: "lanes", by, order: LINKS_ORDER }) as const),
];

const LANE_KIND_TEXT: Readonly<Record<LaneKind, string>> = {
  column: "column",
  category: "category",
  tag: "tag",
  priority: "priority",
  complexity: "complexity",
};

/** What the tree's menu calls each arrangement, by `arrangementName`, under "Arrange by". */
export const ARRANGEMENT_LABELS: Readonly<Record<ArrangementName, string>> = {
  custom: "Custom",
  links: "Links",
  "lanes-by-column": "Columns",
  "lanes-by-category": "Categories",
  "lanes-by-tag": "Tags",
  "lanes-by-priority": "Priority",
  "lanes-by-complexity": "Complexity",
};

/** Where the viewer's account keeps how they arrange the tree of `boardId`. */
export function treeArrangementPreference(boardId: string): AccountPreference {
  return { owner: { kind: "board", boardId }, name: "tree-arrangement" };
}

/** What `arrangement` is called, whatever its order: `custom`, `links` or `lanes-by-column`. */
export function arrangementName(arrangement: TreeArrangement): ArrangementName {
  return arrangement.kind === "lanes" ? `lanes-by-${arrangement.by}` : arrangement.kind;
}

/** The order `arrangement` puts the cards of each column of links in. */
export function orderOf(arrangement: TreeArrangement): TreeOrder {
  return arrangement.kind === "custom" ? LINKS_ORDER : arrangement.order;
}

/** `arrangement` with its cards in `order`, unless it is the viewer's own, which has none. */
export function withOrder(arrangement: TreeArrangement, order: TreeOrder): TreeArrangement {
  return arrangement.kind === "custom" ? arrangement : { ...arrangement, order };
}

/** How `arrangement` shows the cards without links: in rows (`grid`), or one under the other. */
export function viewOf(arrangement: TreeArrangement): View {
  return arrangement.kind !== "custom" && arrangement.asList ? "list" : "grid";
}

/**
 * `arrangement` with the cards without links shown as `view`, unless it is the viewer's own, where
 * they are wherever the viewer put them.
 */
export function withView(arrangement: TreeArrangement, view: View): TreeArrangement {
  if (arrangement.kind === "custom") {
    return arrangement;
  }
  const { asList: _, ...asGrid } = arrangement;
  return view === "list" ? { ...asGrid, asList: true } : asGrid;
}

/**
 * How `arrangement` is kept: its name, then its order unless it is by links, then `list` if it is
 * one, such as `custom`, `lanes-by-column`, `links:created-desc` or `links:created-desc:list`.
 */
export function storedArrangement(arrangement: TreeArrangement): string {
  const order = orderOf(arrangement);
  const name = arrangementName(arrangement);
  return [
    name,
    ...(order.key === "links" ? [] : [storedSort(order)]),
    ...(viewOf(arrangement) === "list" ? ["list"] : []),
  ].join(":");
}

/** The arrangement `stored` names, or custom, as before the viewer chose one. */
export function arrangementFromStorage(stored: string | null): TreeArrangement {
  const [name, ...options] = stored?.split(":") ?? [];
  const arrangement = AUTOMATIC_ARRANGEMENTS.find((choice) => arrangementName(choice) === name);
  return arrangement === undefined
    ? CUSTOM_ARRANGEMENT
    : withView(
        withOrder(arrangement, parsedSort(options[0], TREE_ORDER_KEYS) ?? LINKS_ORDER),
        options.includes("list") ? "list" : "grid",
      );
}

export function sameArrangement(one: TreeArrangement, other: TreeArrangement): boolean {
  return storedArrangement(one) === storedArrangement(other);
}

/**
 * `arrangement` in words that stand on their own, with its order unless it is by links, and
 * whether it is a list, e.g. "Lanes by column" or "By links, creation date, descending, list".
 */
export function arrangementText(arrangement: TreeArrangement): string {
  const order = orderOf(arrangement);
  const ordered =
    (order.key === "links" ? "" : `, ${treeOrderText(order).toLowerCase()}`) +
    (viewOf(arrangement) === "list" ? ", list" : "");
  switch (arrangement.kind) {
    case "custom":
      return "Custom";
    case "links":
      return `By links${ordered}`;
    case "lanes":
      return `Lanes by ${LANE_KIND_TEXT[arrangement.by]}${ordered}`;
  }
}

/** `order` in words, e.g. "Creation date, descending", or "Links". */
export function treeOrderText(order: TreeOrder): string {
  const key = TREE_ORDER_LABELS[order.key];
  return order.key === "links" ? key : `${key}, ${SORT_ORDER_LABELS[order.order].toLowerCase()}`;
}

/** The sort of a kanban column that orders cards as `order` does, or undefined by links. */
export function treeOrderSort(order: TreeOrder): LaneSort | undefined {
  return order.key === "links" ? undefined : { key: order.key, order: order.order };
}
