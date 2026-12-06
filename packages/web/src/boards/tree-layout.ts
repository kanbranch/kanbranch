import type { BoardDetail, Dependency } from "@kanbranch/api-client";
import type { ELK } from "elkjs/lib/elk-api";

/** Size of every card in the tree. Fixed, so ELK can lay the tree out before anything renders. */
export const CARD_NODE_SIZE = { width: 240, height: 76 } as const;

/** What a board's tree layout depends on, and nothing else, so other changes keep the layout. */
export interface TreeShape {
  /** Sorted by id, which follows creation order, so moving cards around keeps the layout. */
  readonly cardIds: readonly string[];
  /** Sorted by prerequisite, then dependent. */
  readonly dependencies: readonly Dependency[];
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Top-left corner of each card, by card id. */
export type TreeLayout = Readonly<Record<string, Point>>;

// Prerequisites to the left of what they unlock, like a tech tree.
const LAYOUT_OPTIONS = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.spacing.nodeNode": "24",
  "elk.spacing.componentComponent": "48",
  "elk.layered.spacing.nodeNodeBetweenLayers": "96",
  "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
};

export function treeShape(board: BoardDetail): TreeShape {
  return {
    cardIds: board.cards.map((card) => card.id).toSorted(),
    dependencies: board.dependencies
      .map(({ prerequisiteId, dependentId }) => ({ prerequisiteId, dependentId }))
      .toSorted(
        (a, b) =>
          compareIds(a.prerequisiteId, b.prerequisiteId) ||
          compareIds(a.dependentId, b.dependentId),
      ),
  };
}

/**
 * Places every card of `shape` with ELK's layered algorithm, prerequisites left of their
 * dependents. ELK loads on first use, so pages without a tree don't download it.
 *
 * @throws Error if ELK fails to load, or rejects the graph (a dependency names a card
 *   that is not in `shape`).
 */
export async function layoutTree(shape: TreeShape): Promise<TreeLayout> {
  const elk = await loadElk();
  const graph = await elk.layout({
    id: "board",
    layoutOptions: LAYOUT_OPTIONS,
    children: shape.cardIds.map((id) => ({ id, ...CARD_NODE_SIZE })),
    edges: shape.dependencies.map(({ prerequisiteId, dependentId }) => ({
      id: `${prerequisiteId}->${dependentId}`,
      sources: [prerequisiteId],
      targets: [dependentId],
    })),
  });
  return Object.fromEntries(
    (graph.children ?? []).map((node) => [node.id, { x: node.x ?? 0, y: node.y ?? 0 }]),
  );
}

let elkInstance: Promise<ELK> | undefined;

function loadElk(): Promise<ELK> {
  elkInstance ??= import("elkjs/lib/elk.bundled.js").then(
    ({ default: Elk }) => new Elk(),
    (error: unknown) => {
      // Let the next layout try again, for example after a network hiccup.
      elkInstance = undefined;
      throw error;
    },
  );
  return elkInstance;
}

function compareIds(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}
