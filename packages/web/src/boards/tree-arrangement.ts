import type { AccountPreference } from "@/preferences/preferences";

/** What the tree's lanes group cards by. */
export const LANE_KINDS = ["column", "category", "tag", "priority", "complexity"] as const;
export type LaneKind = (typeof LANE_KINDS)[number];

/**
 * How the viewer has a board's tree arranged: where they put its cards (`custom`), as its links
 * lay it out (`links`), or that cut into lanes top to bottom, one for each column, category, set
 * of tags or level (`lanes`).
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
  tag: "tag",
  priority: "priority",
  complexity: "complexity",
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
