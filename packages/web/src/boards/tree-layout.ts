import type { Dependency } from "@kanbranch/api-client";
import type { ELK, ElkNode } from "elkjs/lib/elk-api";
import elkWorkerUrl from "elkjs/lib/elk-worker.min.js?url";
import { routeLinks } from "./link-routes";
import { laidOutInLanes } from "./tree-lanes";
import { CARD_NODE_SIZE, edgeIdOf, type TreeLayout, type TreeShape } from "./tree-shape";
import { everyCardPlaced } from "./tree-spots";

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

// Keeps the cards of each layer in the order they are given, instead of the one with the fewest
// crossings.
const IN_GIVEN_ORDER = {
  ...LAYOUT_OPTIONS,
  "elk.layered.crossingMinimization.forceNodeModelOrder": "true",
};

// Each link leaves its prerequisite's right side and enters its dependent's left side at a
// point of its own, near the middle where the handles are, so links never share a line and
// each can be followed.
const CARD_PORTS = {
  "elk.portConstraints": "FIXED_SIDE",
  "elk.portAlignment.default": "CENTER",
  "elk.spacing.portPort": "10",
};

/**
 * Where the cards of `shape` and their links go: laid out by ELK while the viewer placed no card,
 * or put in its lanes from there, and else where the viewer put them, with the links routed
 * around them, the cards it leaves out included.
 *
 * @throws Error as `laidOutByElk` does.
 */
export async function layoutTree(shape: TreeShape): Promise<TreeLayout> {
  if (Object.keys(shape.spots).length > 0 || shape.reserved !== undefined) {
    const cards = everyCardPlaced(shape);
    return { cards, routes: routeLinks(cards, shape.dependencies) };
  }
  const laidOut = await laidOutByElk(shape);
  if (shape.lanes === undefined) {
    return laidOut;
  }
  const { cards, lanes } = laidOutInLanes(laidOut.cards, shape.lanes);
  return { cards, routes: routeLinks(cards, shape.dependencies), lanes };
}

/**
 * Places every card of `shape` with ELK's layered algorithm, prerequisites left of their
 * dependents, the cards of each layer in the order of `shape.ranked` if it has one, and routes
 * the links between them around the cards. ELK runs in a web worker, so big boards don't hold
 * the page up, which starts on first use, so pages without a tree don't download it.
 *
 * @throws Error if ELK fails to load, or rejects the graph (a dependency names a card
 *   that is not in `shape`).
 */
async function laidOutByElk(shape: TreeShape): Promise<TreeLayout> {
  const elk = await loadElk();
  const { width, height } = CARD_NODE_SIZE;
  const graph = await elk.layout<ElkNode>({
    id: "board",
    layoutOptions: shape.ranked === undefined ? LAYOUT_OPTIONS : IN_GIVEN_ORDER,
    children: (shape.ranked ?? shape.cardIds).map((id) => ({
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
