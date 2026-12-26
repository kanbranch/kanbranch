import type { Dependency } from "@kanbranch/api-client";
import type { ELK, ElkNode } from "elkjs/lib/elk-api";
import elkWorkerUrl from "elkjs/lib/elk-worker.min.js?url";
import { routeLinks } from "./link-routes";
import { laidOutInLanes } from "./tree-lanes";
import {
  CARD_NODE_SIZE,
  edgeIdOf,
  type Point,
  type TreeLayout,
  type TreeShape,
} from "./tree-shape";
import { everyCardPlaced, snapped } from "./tree-spots";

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

// Lays the whole board out as one, each card as far left as its links let it, so all the cards that
// require none share the first layer. Otherwise ELK lays out each set of linked cards, and each
// card without links, apart, and then packs them in rows.
const AS_LIST = {
  "elk.separateConnectedComponents": "false",
  "elk.layered.layering.strategy": "LONGEST_PATH_SOURCE",
};

// ELK places cards for links that leave a prerequisite's right side and enter a dependent's left
// side, each at a point of its own near the middle, as `routeLinks` draws them.
const CARD_PORTS = {
  "elk.portConstraints": "FIXED_SIDE",
  "elk.portAlignment.default": "CENTER",
  "elk.spacing.portPort": "10",
};

/**
 * Where the cards of `shape` and their links go: laid out by ELK while the viewer placed no card,
 * or put in its lanes from there, and else where the viewer put them. Every card goes on the grid
 * and the links are routed around the cards the same way in all of them, so an arrangement looks
 * the same once the viewer makes it their own. There, links keep the paths they have in the layout
 * `shown` before, as far as they can.
 *
 * @throws Error as `placedByElk` does.
 */
export async function layoutTree(shape: TreeShape, shown?: TreeLayout): Promise<TreeLayout> {
  if (Object.keys(shape.spots).length > 0 || shape.reserved !== undefined) {
    const cards = everyCardPlaced(shape);
    return { cards, routes: routeLinks(cards, shape.dependencies, shown) };
  }
  const placed = await placedByElk(shape);
  if (shape.lanes === undefined) {
    return { cards: placed, routes: routeLinks(placed, shape.dependencies) };
  }
  const { cards, lanes } = laidOutInLanes(placed, shape.lanes);
  return { cards, routes: routeLinks(cards, shape.dependencies), lanes };
}

/**
 * Places every card of `shape` with ELK's layered algorithm, prerequisites left of their
 * dependents, on the grid, the cards of each layer in the order of `shape.ranked` if it has one,
 * and those without links in rows or in the first layer, as `shape.asList` says. ELK runs in a web
 * worker, so big boards don't hold the page up, which starts on first use, so pages without a tree
 * don't download it.
 *
 * @throws Error if ELK fails to load, or rejects the graph (a dependency names a card
 *   that is not in `shape`).
 */
async function placedByElk(shape: TreeShape): Promise<Record<string, Point>> {
  const elk = await loadElk();
  const { width, height } = CARD_NODE_SIZE;
  const graph = await elk.layout<ElkNode>({
    id: "board",
    layoutOptions: {
      ...(shape.ranked === undefined ? LAYOUT_OPTIONS : IN_GIVEN_ORDER),
      ...(shape.asList && AS_LIST),
    },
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
  return Object.fromEntries(
    (graph.children ?? []).map((node) => [node.id, snapped({ x: node.x ?? 0, y: node.y ?? 0 })]),
  );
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
