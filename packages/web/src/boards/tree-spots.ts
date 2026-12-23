import type { BoardDetail, Dependency } from "@kanbranch/api-client";
import { isPendingCard } from "./card-edits";
import { CARD_NODE_SIZE, type Point, type TreeLayout, type TreeShape } from "./tree-shape";

// Where the viewer put cards in the tree, which is theirs alone. A tree they never arranged lays
// itself out again whenever it changes; once a card has a place of theirs, every card keeps one.

/** The distance between the places cards snap to, which the tree's dots show. */
export const TREE_GRID = 20;

/** The room left between a card the tree places on its own and the cards beside it. */
const LAYER_GAP = 100;
const CARD_GAP = 24;

/** Places for cards by card id: a point, or null to let the tree place the card. */
export type TreeSpots = Readonly<Record<string, Point | null>>;

/** The point of the grid nearest `point`. */
export function snapped({ x, y }: Point): Point {
  // Adding 0 turns -0 into 0, which JSON would do anyway.
  return {
    x: Math.round(x / TREE_GRID) * TREE_GRID + 0,
    y: Math.round(y / TREE_GRID) * TREE_GRID + 0,
  };
}

/** Whether the viewer placed a card of the board, so its tree no longer lays itself out. */
export function isArranged(board: BoardDetail): boolean {
  return board.cards.some(({ treeSpot }) => treeSpot !== null);
}

/** The board with the cards `spots` names placed there. */
export function withTreeSpots(board: BoardDetail, spots: TreeSpots): BoardDetail {
  return {
    ...board,
    cards: board.cards.map((card) => {
      const spot = spots[card.id];
      return spot === undefined ? card : { ...card, treeSpot: spot };
    }),
  };
}

/**
 * The places to save so that every card stays where `layout` shows it, on the grid: those of the
 * cards without one of their own.
 */
export function spotsToKeep(board: BoardDetail, layout: TreeLayout): Record<string, Point> {
  return Object.fromEntries(
    board.cards.flatMap(({ id, treeSpot }) => {
      const shown = layout.cards[id];
      return treeSpot !== null || shown === undefined || isPendingCard(id)
        ? []
        : [[id, snapped(shown)]];
    }),
  );
}

/**
 * The places to save so that every card stays where `layout` shows it, on the grid, its own place
 * or not, as when the viewer takes an automatic arrangement for their own.
 */
export function spotsShown(board: BoardDetail, layout: TreeLayout): Record<string, Point> {
  return Object.fromEntries(
    board.cards.flatMap(({ id }) => {
      const shown = layout.cards[id];
      return shown === undefined || isPendingCard(id) ? [] : [[id, snapped(shown)]];
    }),
  );
}

/**
 * Every card of `shape` with its place: its own, or for a card without one, right of the cards
 * it requires, else left of those that require it, else below them all, where no card is. The
 * same cards always get the same places, so the tree looks the same each time.
 */
export function everyCardPlaced({
  cardIds,
  dependencies,
  spots,
}: TreeShape): Record<string, Point> {
  const placed = new Map<string, Point>(Object.entries(spots));
  let waiting = cardIds.filter((id) => !placed.has(id));
  while (waiting.length > 0) {
    // Cards beside others first, so chains of new cards grow from the ones placed.
    const next = waiting.find((id) => spotBeside(id, dependencies, placed) !== undefined);
    const id = next ?? waiting[0];
    if (id === undefined) {
      break;
    }
    placed.set(id, freeSpot(spotBeside(id, dependencies, placed) ?? spotBelow(placed), placed));
    waiting = waiting.filter((other) => other !== id);
  }
  return Object.fromEntries(placed);
}

/** Where a card goes for its links to the cards already placed, or undefined without any. */
function spotBeside(
  cardId: string,
  dependencies: readonly Dependency[],
  placed: ReadonlyMap<string, Point>,
): Point | undefined {
  const spotsOf = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const spot = placed.get(id);
      return spot === undefined ? [] : [spot];
    });
  const prerequisites = spotsOf(
    dependencies.filter((link) => link.dependentId === cardId).map((link) => link.prerequisiteId),
  );
  const step = CARD_NODE_SIZE.width + LAYER_GAP;
  if (prerequisites.length > 0) {
    return snapped({
      x: Math.max(...prerequisites.map(({ x }) => x)) + step,
      y: averageOf(prerequisites.map(({ y }) => y)),
    });
  }
  const dependents = spotsOf(
    dependencies.filter((link) => link.prerequisiteId === cardId).map((link) => link.dependentId),
  );
  return dependents.length === 0
    ? undefined
    : snapped({
        x: Math.min(...dependents.map(({ x }) => x)) - step,
        y: averageOf(dependents.map(({ y }) => y)),
      });
}

/** Under the lowest card, in line with the leftmost. */
function spotBelow(placed: ReadonlyMap<string, Point>): Point {
  const spots = [...placed.values()];
  if (spots.length === 0) {
    return { x: 0, y: 0 };
  }
  return snapped({
    x: Math.min(...spots.map(({ x }) => x)),
    y: Math.max(...spots.map(({ y }) => y)) + CARD_NODE_SIZE.height + CARD_GAP,
  });
}

/** The first place from `spot` down that no card covers. */
function freeSpot(spot: Point, placed: ReadonlyMap<string, Point>): Point {
  let { y } = spot;
  const isTaken = () =>
    [...placed.values()].some(
      (other) =>
        Math.abs(other.x - spot.x) < CARD_NODE_SIZE.width + CARD_GAP &&
        Math.abs(other.y - y) < CARD_NODE_SIZE.height + CARD_GAP,
    );
  while (isTaken()) {
    y += TREE_GRID;
  }
  return { x: spot.x, y };
}

function averageOf(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
