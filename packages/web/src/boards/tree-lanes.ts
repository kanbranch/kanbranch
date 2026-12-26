import type { TreeLanes } from "./tree-lane-groups";
import { CARD_NODE_SIZE, type Point } from "./tree-shape";

/** Room above a lane's cards, for its name, and below them. */
const LANE_TOP = 40;
const LANE_BOTTOM = 24;
// With these, cards on the grid get lanes on the grid, which become groups as they are.
/** Room between lanes, a step of the grid, so one line of dots shows, and beside the cards. */
const LANE_GAP = 20;
const LANE_SIDE = 40;
/** From one row of cards in a lane to the next. */
const ROW_STEP = CARD_NODE_SIZE.height + 24;
/** How far lanes reach past the cards they hold, so fitting the view can show them whole. */
export const LANE_MARGINS = { top: LANE_TOP, bottom: LANE_BOTTOM, side: LANE_SIDE };

/** A lane of the tree: a band across it holding the cards of one group, such as a column's. */
export interface LaneBand {
  /** The lane's key in its `TreeLanes`. */
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The cards placed at `cards`, as their links lay them out, put in the lanes `lanes` gives them
 * instead, one under the other, with the bands of the lanes that hold any. Each card stays in its
 * column of links, so links still go left to right, and in a lane, cards side by side in the
 * layout stay side by side, in rows as close as the layout allows.
 */
export function laidOutInLanes(
  cards: Readonly<Record<string, Point>>,
  lanes: TreeLanes,
): { cards: Record<string, Point>; lanes: LaneBand[] } {
  const placed = Object.entries(cards);
  if (placed.length === 0) {
    return { cards: {}, lanes: [] };
  }
  const left = Math.min(...placed.map(([, { x }]) => x)) - LANE_SIDE;
  const right = Math.max(...placed.map(([, { x }]) => x)) + CARD_NODE_SIZE.width + LANE_SIDE;
  const arranged: Record<string, Point> = {};
  const bands: LaneBand[] = [];
  let top = 0;
  for (const key of lanes.order) {
    const inLane = placed
      .filter(([id]) => lanes.of[id] === key)
      .toSorted(([, a], [, b]) => a.y - b.y || a.x - b.x);
    if (inLane.length === 0) {
      continue;
    }
    const rows = rowsOf(inLane.map(([, spot]) => spot.y));
    for (const [index, [id, { x }]] of inLane.entries()) {
      arranged[id] = { x, y: top + LANE_TOP + (rows[index] ?? 0) * ROW_STEP };
    }
    const rowCount = Math.max(...rows) + 1;
    const height = LANE_TOP + (rowCount - 1) * ROW_STEP + CARD_NODE_SIZE.height + LANE_BOTTOM;
    bands.push({ key, x: left, y: top, width: right - left, height });
    top += height + LANE_GAP;
  }
  return { cards: arranged, lanes: bands };
}

/**
 * The row of each of the sorted tops `ys`: a card starts a new row unless it overlaps the first
 * card of the row before it. Cards in the same column of the layout never overlap, so they never
 * share a row.
 */
function rowsOf(ys: readonly number[]): number[] {
  const rows: number[] = [];
  let row = -1;
  let rowTop = Number.NEGATIVE_INFINITY;
  for (const y of ys) {
    if (y >= rowTop + CARD_NODE_SIZE.height) {
      row += 1;
      rowTop = y;
    }
    rows.push(row);
  }
  return rows;
}
