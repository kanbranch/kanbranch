import type { Point, Rect, Size } from "@/components/window-position";

/** Room between a card and the list beside it, for the lines to curve in. */
const SIDE_GAP = 40;
/** Room the list keeps from cards above and below it, and from the edges of the board. */
const MARGIN = 8;
/** How far a line leaves a box sideways before it turns, at least. */
const MIN_REACH = 20;

/** A place for the list, and how good it is: lower is better in each, the first ones first. */
interface Candidate {
  readonly spot: Point;
  readonly cost: readonly [onCard: number, covered: number, notRight: number, distance: number];
}

/**
 * Where the list of what blocks `card` goes, by its top left corner: as near as it can be to the
 * right of the card without covering any of `cards`, the card included. Without such a place on
 * the right it takes the nearest elsewhere, and on a full board the one that covers least, but
 * not the card itself.
 */
export function listSpot(card: Rect, list: Size, cards: readonly Rect[], board: Rect): Point {
  const ideal: Point = { x: right(card) + SIDE_GAP, y: card.y };
  const last: Point = {
    x: right(board) - MARGIN - list.width,
    y: bottom(board) - MARGIN - list.height,
  };
  // A free place that can't be nearer touches the board's edge, a card, or the ideal place.
  const xs = cards.flatMap((other) => [right(other) + SIDE_GAP, other.x - SIDE_GAP - list.width]);
  const ys = cards.flatMap((other) => [bottom(other) + MARGIN, other.y - MARGIN - list.height]);
  const columns = withinReach([ideal.x, last.x, ...xs], board.x + MARGIN, last.x);
  const rows = withinReach([ideal.y, last.y, ...ys], board.y + MARGIN, last.y);

  const candidates = columns.flatMap((x) =>
    rows.map((y): Candidate => {
      const box = { x, y, ...list };
      const onCard = sharedArea(box, card) > 0 ? 1 : 0;
      const covered = cards.reduce((sum, other) => sum + sharedArea(box, other), 0);
      const notRight = x < right(card) ? 1 : 0;
      return {
        spot: { x, y },
        cost: [onCard, covered, notRight, Math.hypot(x - ideal.x, y - ideal.y)],
      };
    }),
  );
  const [first, ...others] = candidates;
  return first === undefined
    ? ideal
    : others.reduce((best, next) => (isCheaper(next, best) ? next : best), first).spot;
}

/**
 * The curve from the list, at the height `y` of one of its rows, to the middle of the side of
 * `card` that faces it, as an SVG path. With the card above or below the list there is no such
 * side, so the curve goes around, on the right where `board` has room for it.
 */
export function linePath(list: Rect, y: number, card: Rect, board: Rect): string {
  const cardY = card.y + card.height / 2;
  if (right(card) <= list.x) {
    const reach = Math.max((list.x - right(card)) / 2, MIN_REACH);
    return curve({ x: list.x, y }, -reach, { x: right(card), y: cardY }, reach);
  }
  if (card.x >= right(list)) {
    const reach = Math.max((card.x - right(list)) / 2, MIN_REACH);
    return curve({ x: right(list), y }, reach, { x: card.x, y: cardY }, -reach);
  }
  const farRight = Math.max(right(list), right(card)) + 2 * MIN_REACH;
  if (farRight <= right(board)) {
    const from = { x: right(list), y };
    const to = { x: right(card), y: cardY };
    return curve(from, farRight - from.x, to, farRight - to.x);
  }
  const farLeft = Math.min(list.x, card.x) - 2 * MIN_REACH;
  return curve({ x: list.x, y }, farLeft - list.x, { x: card.x, y: cardY }, farLeft - card.x);
}

/** A box with round corners, as cards and the list are drawn. */
export interface RoundedRect extends Rect {
  readonly radius: number;
}

/**
 * The band from `card` to the list of what blocks it, between the sides of the two that face
 * each other, as an SVG path: with the card, it shows which card the list is about. Its edges
 * leave each box along the box's own edges, over the round corners on that side, so the card,
 * the band and the list read as one shape. Undefined when they overlap, with no side facing the
 * other.
 */
export function beamPath(card: RoundedRect, list: RoundedRect): string | undefined {
  const cardCorner = cornerOf(card);
  const listCorner = cornerOf(list);
  if (right(card) <= list.x) {
    const middle = (right(card) + list.x) / 2;
    return sidewaysBand(card, right(card) - cardCorner, list, list.x + listCorner, middle);
  }
  if (card.x >= right(list)) {
    const middle = (card.x + right(list)) / 2;
    return sidewaysBand(card, card.x + cardCorner, list, right(list) - listCorner, middle);
  }
  if (bottom(card) <= list.y) {
    const middle = (bottom(card) + list.y) / 2;
    return uprightBand(card, bottom(card) - cardCorner, list, list.y + listCorner, middle);
  }
  if (card.y >= bottom(list)) {
    const middle = (card.y + bottom(list)) / 2;
    return uprightBand(card, card.y + cardCorner, list, bottom(list) - listCorner, middle);
  }
  return undefined;
}

/** The radius of the corners of `box`, which can't be more than half its shorter side. */
function cornerOf(box: RoundedRect): number {
  return Math.max(0, Math.min(box.radius, box.width / 2, box.height / 2));
}

/**
 * A band from `from`, starting at `fromX`, to `to`, ending at `toX`, as tall as each at its
 * end. Its edges curve around `middle`, leaving and reaching both ends level.
 */
function sidewaysBand(from: Rect, fromX: number, to: Rect, toX: number, middle: number): string {
  const [x1, x2, mx] = [fromX, toX, middle].map(Math.round);
  const [top1, bottom1, top2, bottom2] = [from.y, bottom(from), to.y, bottom(to)].map(Math.round);
  return (
    `M ${x1} ${top1} C ${mx} ${top1}, ${mx} ${top2}, ${x2} ${top2} ` +
    `L ${x2} ${bottom2} C ${mx} ${bottom2}, ${mx} ${bottom1}, ${x1} ${bottom1} Z`
  );
}

/**
 * A band from `from`, starting at `fromY`, to `to`, ending at `toY`, as wide as each at its end.
 * Its edges curve around `middle`, leaving and reaching both ends upright.
 */
function uprightBand(from: Rect, fromY: number, to: Rect, toY: number, middle: number): string {
  const [y1, y2, my] = [fromY, toY, middle].map(Math.round);
  const [left1, right1, left2, right2] = [from.x, right(from), to.x, right(to)].map(Math.round);
  return (
    `M ${left1} ${y1} C ${left1} ${my}, ${left2} ${my}, ${left2} ${y2} ` +
    `L ${right2} ${y2} C ${right2} ${my}, ${right1} ${my}, ${right1} ${y1} Z`
  );
}

/**
 * The part of `rect` inside `box`. Wholly outside it, what is left is the edge it went past, so
 * a line to it still points the right way.
 */
export function clippedTo(rect: Rect, box: Rect): Rect {
  const x = clamp(rect.x, box.x, right(box));
  const y = clamp(rect.y, box.y, bottom(box));
  return {
    x,
    y,
    width: clamp(right(rect), box.x, right(box)) - x,
    height: clamp(bottom(rect), box.y, bottom(box)) - y,
  };
}

/** A curve that leaves `from` and reaches `to` sideways, by how far each of its handles pulls. */
function curve(from: Point, fromReach: number, to: Point, toReach: number): string {
  const [x1, y1, x2, y2] = [from.x, from.y, to.x, to.y].map(Math.round);
  const [handle1, handle2] = [from.x + fromReach, to.x + toReach].map(Math.round);
  return `M ${x1} ${y1} C ${handle1} ${y1}, ${handle2} ${y2}, ${x2} ${y2}`;
}

/** `values` moved between `min` and `max`, each once. */
function withinReach(values: readonly number[], min: number, max: number): number[] {
  return [...new Set(values.map((value) => clamp(value, min, max)))];
}

function isCheaper(one: Candidate, other: Candidate): boolean {
  const differing = one.cost.findIndex((cost, index) => cost !== other.cost[index]);
  return differing !== -1 && (one.cost[differing] ?? 0) < (other.cost[differing] ?? 0);
}

function sharedArea(one: Rect, other: Rect): number {
  const width = Math.min(right(one), right(other)) - Math.max(one.x, other.x);
  const height = Math.min(bottom(one), bottom(other)) - Math.max(one.y, other.y);
  return width > 0 && height > 0 ? width * height : 0;
}

function right(rect: Rect): number {
  return rect.x + rect.width;
}

function bottom(rect: Rect): number {
  return rect.y + rect.height;
}

/** Between `min` and `max`, or `min` when there is no room. */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}
