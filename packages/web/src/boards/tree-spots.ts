import type { BoardDetail, Card, Dependency } from "@kanbranch/api-client";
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

/** Where the viewer put `cards`, leaving out those they didn't place. */
export function placesOf(cards: readonly Pick<Card, "treeSpot">[]): Point[] {
  return cards.flatMap(({ treeSpot }) => (treeSpot === null ? [] : [treeSpot]));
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
 * it requires, else left of those that require it, else below them all, where no card is, nor a
 * card it leaves out (`reserved`). The same cards always get the same places, so the tree looks
 * the same each time.
 */
export function everyCardPlaced({
  cardIds,
  dependencies,
  spots,
  reserved = [],
}: TreeShape): Record<string, Point> {
  const placed = new Map<string, Point>(Object.entries(spots));
  const taken = () => [...placed.values(), ...reserved];
  let waiting = cardIds.filter((id) => !placed.has(id));
  while (waiting.length > 0) {
    // Cards beside others first, so chains of new cards grow from the ones placed.
    const next = waiting.find((id) => spotBeside(id, dependencies, placed) !== undefined);
    const id = next ?? waiting[0];
    if (id === undefined) {
      break;
    }
    placed.set(id, freeSpot(spotBeside(id, dependencies, placed) ?? spotBelow(taken()), taken()));
    waiting = waiting.filter((other) => other !== id);
  }
  return Object.fromEntries(placed);
}

/**
 * `places` moved together, as little as it takes up or down the grid, down first, for none of
 * them to cover any of `reserved`, the places of cards the tree leaves out, which would show
 * under them again.
 */
export function clearOfReserved(
  places: Readonly<Record<string, Point>>,
  reserved: readonly Point[],
): Record<string, Point> {
  const spots = Object.values(places);
  const covers = (offset: number) =>
    spots.some((spot) =>
      reserved.some((other) => overlap({ x: spot.x, y: spot.y + offset }, other)),
    );
  let step = 0;
  let offset = 0;
  while (covers(offset)) {
    // 0, then 1 down, 1 up, 2 down, 2 up...
    step += 1;
    offset = (step % 2 === 1 ? 1 : -1) * Math.ceil(step / 2) * TREE_GRID;
  }
  return Object.fromEntries(
    Object.entries(places).map(([id, { x, y }]) => [id, { x, y: y + offset }]),
  );
}

function overlap(one: Point, other: Point): boolean {
  return (
    Math.abs(one.x - other.x) < CARD_NODE_SIZE.width &&
    Math.abs(one.y - other.y) < CARD_NODE_SIZE.height
  );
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

/** Under the lowest of `spots`, in line with the leftmost. */
function spotBelow(spots: readonly Point[]): Point {
  if (spots.length === 0) {
    return { x: 0, y: 0 };
  }
  return snapped({
    x: Math.min(...spots.map(({ x }) => x)),
    y: Math.max(...spots.map(({ y }) => y)) + CARD_NODE_SIZE.height + CARD_GAP,
  });
}

/** The first place from `spot` down that none of the cards at `taken` covers. */
function freeSpot(spot: Point, taken: readonly Point[]): Point {
  let { y } = spot;
  const isTaken = () =>
    taken.some(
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
