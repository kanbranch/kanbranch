import type { Dependency } from "@kanbranch/api-client";
import { CARD_NODE_SIZE, edgeIdOf, type Point, type TreeLayout } from "./tree-shape";

// The paths of the links between cards people placed, which no layout algorithm routed: in
// horizontal and vertical segments, around the cards where there is a way.

/** How far a link goes straight out of a card before it may bend. */
const STUB = 16;
/** How far links keep from the cards they pass. */
const CLEARANCE = 8;
/** How far beyond a card's edge a link going around it runs. */
const LANE_OFFSET = 12;
/** How far apart links leave or enter the same card, when it has room. */
const PORT_GAP = 10;
/** Kept free of links at the top and bottom of a card's side. */
const PORT_MARGIN = 12;

// What a path costs, in pixels of length, so a longer one is taken only when it is worth it.
const BEND_COST = 40;
const OVERLAP_COST = 150;
const CARD_COST = 2000;

type Segment = readonly [Point, Point];

/** A path already given to a link, which others try not to run along. */
interface Taken {
  readonly prerequisiteId: string;
  readonly segments: readonly Segment[];
}

/**
 * The path of each link between the placed `cards`, by `edgeIdOf`: from the prerequisite's right
 * side to the dependent's left, around the other cards, as short and as straight as it can, and
 * apart from the links before it. A path crosses cards only when every way does. Links of cards
 * that are not placed are left out.
 *
 * With the layout `shown` before, links whose cards stay where they are, or move together, keep
 * their path unless a card is now in its way, so moving a card changes no links but its own.
 */
export function routeLinks(
  cards: Readonly<Record<string, Point>>,
  dependencies: readonly Dependency[],
  shown?: TreeLayout,
): Record<string, readonly Point[]> {
  const links = dependencies.filter(
    ({ prerequisiteId, dependentId }) =>
      cards[prerequisiteId] !== undefined && cards[dependentId] !== undefined,
  );
  const kept = shown === undefined ? {} : keptPaths(cards, links, shown);
  const portOf = portsOf(cards, links, kept);
  const taken: Taken[] = links.flatMap((link) => {
    const path = kept[edgeIdOf(link)];
    return path === undefined
      ? []
      : [{ prerequisiteId: link.prerequisiteId, segments: segmentsOf(path) }];
  });
  return Object.fromEntries(
    links.map((link) => {
      const id = edgeIdOf(link);
      const keptPath = kept[id];
      if (keptPath !== undefined) {
        return [id, keptPath];
      }
      const from = portOf(link, "prerequisiteId");
      const to = portOf(link, "dependentId");
      const path = bestPath(from, to, link, cards, taken);
      taken.push({ prerequisiteId: link.prerequisiteId, segments: segmentsOf(path) });
      return [id, path];
    }),
  );
}

/** The paths of `shown` that still lead to their cards and cross no more cards than before. */
function keptPaths(
  cards: Readonly<Record<string, Point>>,
  links: readonly Dependency[],
  shown: TreeLayout,
): Record<string, readonly Point[]> {
  const movedBy = (id: string): Point | undefined => {
    const [now, before] = [cards[id], shown.cards[id]];
    return now && before && { x: now.x - before.x, y: now.y - before.y };
  };
  return Object.fromEntries(
    links.flatMap((link) => {
      const id = edgeIdOf(link);
      const path = shown.routes[id];
      const [by, dependentBy] = [movedBy(link.prerequisiteId), movedBy(link.dependentId)];
      if (!path || !by || by.x !== dependentBy?.x || by.y !== dependentBy.y) {
        return [];
      }
      const moved =
        by.x === 0 && by.y === 0 ? path : path.map(({ x, y }) => ({ x: x + by.x, y: y + by.y }));
      const isClear =
        cardsCrossed(segmentsOf(moved), link, cards) <=
        cardsCrossed(segmentsOf(path), link, shown.cards);
      return isClear ? [[id, moved] as const] : [];
    }),
  );
}

/**
 * Where each link leaves its prerequisite and enters its dependent: a point of its own around the
 * middle of the side, in the order of the cards at the other end, so links cross less. Links with
 * a `kept` path stay where it has them, and the others go between them in that order.
 */
function portsOf(
  cards: Readonly<Record<string, Point>>,
  links: readonly Dependency[],
  kept: Readonly<Record<string, readonly Point[]>>,
): (link: Dependency, end: keyof Dependency) => Point {
  const spotOf = (id: string): Point => cards[id] ?? { x: 0, y: 0 };
  return (link, end) => {
    const other = end === "prerequisiteId" ? "dependentId" : "prerequisiteId";
    const card = spotOf(link[end]);
    const middle = card.y + CARD_NODE_SIZE.height / 2;
    const siblings = links
      .filter((sibling) => sibling[end] === link[end])
      .toSorted((one, two) => spotOf(one[other]).y - spotOf(two[other]).y);
    const offsets = offsetsAround(
      siblings.map((sibling) => {
        const point = kept[edgeIdOf(sibling)]?.at(end === "prerequisiteId" ? 0 : -1);
        return point === undefined ? undefined : point.y - middle;
      }),
    );
    return {
      x: end === "prerequisiteId" ? card.x + CARD_NODE_SIZE.width : card.x,
      y: middle + (offsets[siblings.indexOf(link)] ?? 0),
    };
  };
}

/**
 * How far from the middle of a card's side each of its links goes, in their order: where `kept`
 * has it, or `PORT_GAP` from the one before, closer where there is less room.
 */
function offsetsAround(kept: readonly (number | undefined)[]): number[] {
  const limit = CARD_NODE_SIZE.height / 2 - PORT_MARGIN;
  if (kept.every((offset) => offset === undefined)) {
    const gap = Math.min(PORT_GAP, (2 * limit) / Math.max(1, kept.length - 1));
    return kept.map((_, index) => (index - (kept.length - 1) / 2) * gap);
  }
  const offsets = [...kept];
  const firstKept = offsets.findIndex((offset) => offset !== undefined);
  // Up from the first one kept, then down from it.
  for (let index = firstKept - 1; index >= 0; index -= 1) {
    const below = offsets[index + 1] ?? 0;
    offsets[index] = below - Math.min(PORT_GAP, (below + limit) / (index + 2));
  }
  for (let index = firstKept + 1; index < offsets.length; index += 1) {
    if (offsets[index] === undefined) {
      const above = offsets[index - 1] ?? 0;
      const next = kept.findIndex((offset, at) => at > index && offset !== undefined);
      const end = next === -1 ? limit : (kept[next] ?? limit);
      const steps = (next === -1 ? offsets.length : next) - index + 1;
      offsets[index] = above + Math.min(PORT_GAP, (end - above) / steps);
    }
  }
  return offsets.map((offset) => offset ?? 0);
}

function bestPath(
  from: Point,
  to: Point,
  link: Dependency,
  cards: Readonly<Record<string, Point>>,
  taken: readonly Taken[],
): readonly Point[] {
  const candidates = candidatePaths(from, to, Object.values(cards))
    .map((path) => ({ path, cost: lengthOf(path) + BEND_COST * (path.length - 2) }))
    .toSorted((one, two) => one.cost - two.cost);
  let best: { path: readonly Point[]; cost: number } | undefined;
  for (const { path, cost } of candidates) {
    // The rest only cost more.
    if (best !== undefined && cost >= best.cost) {
      break;
    }
    const segments = segmentsOf(path);
    const total =
      cost +
      CARD_COST * cardsCrossed(segments, link, cards) +
      OVERLAP_COST * overlaps(segments, link, taken);
    if (best === undefined || total < best.cost) {
      best = { path, cost: total };
    }
  }
  return best?.path ?? [from, to];
}

/** The ways from `from` to `to` worth trying: straight, with one vertical, and with two. */
function candidatePaths(from: Point, to: Point, cards: readonly Point[]): (readonly Point[])[] {
  const start = from.x + STUB;
  const end = to.x - STUB;
  const paths: (readonly Point[])[] = [];
  if (end >= start) {
    if (Math.abs(from.y - to.y) < 1) {
      paths.push([from, to]);
    } else {
      const steps = [0, 1, 2, 3, 4, 5].flatMap((step) => [
        start + step * PORT_GAP,
        end - step * PORT_GAP,
      ]);
      const besideCards = cards.flatMap(({ x }) => [x - STUB, x + CARD_NODE_SIZE.width + STUB]);
      const channels = [
        (start + end) / 2,
        ...steps,
        ...besideCards.toSorted((one, two) => one - two),
      ];
      for (const x of new Set(channels.filter((x) => x >= start && x <= end))) {
        paths.push([from, { x, y: from.y }, { x, y: to.y }, to]);
      }
    }
  }
  const lanes = new Set(
    cards
      .flatMap(({ y }) => [y - LANE_OFFSET, y + CARD_NODE_SIZE.height + LANE_OFFSET])
      .toSorted((one, two) => one - two),
  );
  for (const y of lanes) {
    for (const out of [start, start + PORT_GAP]) {
      for (const back of [end, end - PORT_GAP]) {
        paths.push([
          from,
          { x: out, y: from.y },
          { x: out, y },
          { x: back, y },
          { x: back, y: to.y },
          to,
        ]);
      }
    }
  }
  return paths;
}

/** How many times the segments pass over a card, the link's own included. */
function cardsCrossed(
  segments: readonly Segment[],
  link: Dependency,
  cards: Readonly<Record<string, Point>>,
): number {
  let count = 0;
  for (const [id, card] of Object.entries(cards)) {
    // A link touches the sides of its own cards.
    const isEnd = id === link.prerequisiteId || id === link.dependentId;
    const margin = isEnd ? 0 : CLEARANCE;
    count += segments.filter((segment) => passesOver(segment, card, margin)).length;
  }
  return count;
}

function passesOver([a, b]: Segment, card: Point, margin: number): boolean {
  return (
    Math.max(a.x, b.x) > card.x - margin &&
    Math.min(a.x, b.x) < card.x + CARD_NODE_SIZE.width + margin &&
    Math.max(a.y, b.y) > card.y - margin &&
    Math.min(a.y, b.y) < card.y + CARD_NODE_SIZE.height + margin
  );
}

/** How many of the segments run along one of another prerequisite's links. */
function overlaps(segments: readonly Segment[], link: Dependency, taken: readonly Taken[]): number {
  const others = taken
    .filter(({ prerequisiteId }) => prerequisiteId !== link.prerequisiteId)
    .flatMap((path) => path.segments);
  return segments.filter((segment) => others.some((other) => runAlong(segment, other))).length;
}

/** Whether two segments lie on the same line, or nearly, and share some of it. */
function runAlong([a, b]: Segment, [c, d]: Segment): boolean {
  const near = 4;
  const share = (a1: number, b1: number, c1: number, d1: number) =>
    Math.min(Math.max(a1, b1), Math.max(c1, d1)) - Math.max(Math.min(a1, b1), Math.min(c1, d1)) > 0;
  const bothVertical = a.x === b.x && c.x === d.x;
  const bothHorizontal = a.y === b.y && c.y === d.y;
  return (
    (bothVertical && Math.abs(a.x - c.x) < near && share(a.y, b.y, c.y, d.y)) ||
    (bothHorizontal && Math.abs(a.y - c.y) < near && share(a.x, b.x, c.x, d.x))
  );
}

function segmentsOf(path: readonly Point[]): Segment[] {
  return path.slice(1).flatMap((point, index) => {
    const before = path[index];
    return before === undefined ? [] : [[before, point] as const];
  });
}

function lengthOf(path: readonly Point[]): number {
  return segmentsOf(path).reduce(
    (length, [a, b]) => length + Math.abs(b.x - a.x) + Math.abs(b.y - a.y),
    0,
  );
}
