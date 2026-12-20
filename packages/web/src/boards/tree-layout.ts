import type { BoardDetail, Dependency } from "@kanbranch/api-client";
import type { ELK, ElkNode } from "elkjs/lib/elk-api";
import elkWorkerUrl from "elkjs/lib/elk-worker.min.js?url";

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

/** Where the cards of a tree go, and the links between them. */
export interface TreeLayout {
  /** Top-left corner of each card, by card id. */
  readonly cards: Readonly<Record<string, Point>>;
  /**
   * The path of each link, by `edgeIdOf`: from the prerequisite's right side to the dependent's
   * left, in horizontal and vertical segments that go around cards.
   */
  readonly routes: Readonly<Record<string, readonly Point[]>>;
}

// Prerequisites to the left of what they unlock, like a tech tree. Links bend in the gaps
// between layers, away from the cards.
const LAYOUT_OPTIONS = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.edgeRouting": "ORTHOGONAL",
  "elk.spacing.nodeNode": "24",
  "elk.spacing.edgeNode": "16",
  "elk.spacing.componentComponent": "48",
  "elk.layered.spacing.nodeNodeBetweenLayers": "96",
  "elk.layered.spacing.edgeNodeBetweenLayers": "32",
  "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
};

// Each link leaves its prerequisite's right side and enters its dependent's left side at a
// point of its own, near the middle where the handles are, so links never share a line and
// each can be followed.
const CARD_PORTS = {
  "elk.portConstraints": "FIXED_SIDE",
  "elk.portAlignment.default": "CENTER",
  "elk.spacing.portPort": "10",
};

export function edgeIdOf({ prerequisiteId, dependentId }: Dependency): string {
  return `${prerequisiteId}->${dependentId}`;
}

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
 * dependents, and routes the links between them around the cards. ELK runs in a web worker,
 * so big boards don't hold the page up, which starts on first use, so pages without a tree
 * don't download it.
 *
 * @throws Error if ELK fails to load, or rejects the graph (a dependency names a card
 *   that is not in `shape`).
 */
export async function layoutTree(shape: TreeShape): Promise<TreeLayout> {
  const elk = await loadElk();
  const { width, height } = CARD_NODE_SIZE;
  const graph = await elk.layout<ElkNode>({
    id: "board",
    layoutOptions: LAYOUT_OPTIONS,
    children: shape.cardIds.map((id) => ({
      id,
      width,
      height,
      layoutOptions: CARD_PORTS,
      ports: shape.dependencies.flatMap((dependency) => [
        ...(dependency.dependentId === id ? [port(dependency, "WEST")] : []),
        ...(dependency.prerequisiteId === id ? [port(dependency, "EAST")] : []),
      ]),
    })),
    edges: shape.dependencies.map((dependency) => ({
      id: edgeIdOf(dependency),
      sources: [port(dependency, "EAST").id],
      targets: [port(dependency, "WEST").id],
    })),
  });
  return {
    cards: Object.fromEntries(
      (graph.children ?? []).map((node) => [node.id, { x: node.x ?? 0, y: node.y ?? 0 }]),
    ),
    routes: Object.fromEntries(
      (graph.edges ?? []).flatMap(({ id, sections }) => {
        const [section] = sections ?? [];
        return section === undefined
          ? []
          : [[id, [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]]];
      }),
    ),
  };
}

/** Where a link leaves its prerequisite (east) or enters its dependent (west). */
function port(dependency: Dependency, side: "EAST" | "WEST") {
  return {
    id: `${edgeIdOf(dependency)}:${side}`,
    layoutOptions: { "elk.port.side": side },
  };
}

let elkInstance: Promise<ELK> | undefined;

function loadElk(): Promise<ELK> {
  elkInstance ??= import("elkjs/lib/elk-api.js").then(
    ({ default: Elk }) => new Elk({ workerUrl: elkWorkerUrl }),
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
