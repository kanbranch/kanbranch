import type { Point } from "./tree-shape";

/**
 * An SVG path through `points`, with each corner rounded to `radius`, or less where a segment
 * is too short for it. Repeated points are passed over.
 *
 * @throws Error if `points` has fewer than two distinct points.
 */
export function roundedPath(points: readonly Point[], radius: number): string {
  const distinct = withoutRepeats(points);
  const [first, ...rest] = distinct;
  const last = rest.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error("A path needs at least two distinct points.");
  }
  const commands = [`M ${first.x} ${first.y}`];
  for (let index = 1; index < distinct.length - 1; index += 1) {
    const [before, corner, after] = [distinct[index - 1], distinct[index], distinct[index + 1]];
    if (before === undefined || corner === undefined || after === undefined) {
      continue;
    }
    const round = Math.min(radius, distance(before, corner) / 2, distance(corner, after) / 2);
    const start = towards(corner, before, round);
    const end = towards(corner, after, round);
    commands.push(`L ${start.x} ${start.y}`, `Q ${corner.x} ${corner.y} ${end.x} ${end.y}`);
  }
  commands.push(`L ${last.x} ${last.y}`);
  return commands.join(" ");
}

/**
 * The point halfway along `points`, by length.
 *
 * @throws Error if `points` is empty.
 */
export function midpointOf(points: readonly Point[]): Point {
  const [first] = points;
  if (first === undefined) {
    throw new Error("An empty path has no middle.");
  }
  let left = pathLength(points) / 2;
  for (let index = 1; index < points.length; index += 1) {
    const [from, to] = [points[index - 1], points[index]];
    if (from === undefined || to === undefined) {
      continue;
    }
    const length = distance(from, to);
    if (length >= left && length > 0) {
      return towards(from, to, left);
    }
    left -= length;
  }
  return points.at(-1) ?? first;
}

/** A point on a path, with the way the path heads there in degrees, clockwise from rightwards. */
export type PathSpot = Point & { readonly heading: number };

/**
 * The spot `length` along `points` from their start, or their end on a shorter path.
 *
 * @throws Error if `points` is empty.
 */
export function spotAlong(points: readonly Point[], length: number): PathSpot {
  const distinct = withoutRepeats(points);
  const [first] = distinct;
  if (first === undefined) {
    throw new Error("An empty path has no spots.");
  }
  let left = Math.max(length, 0);
  let heading = 0;
  for (let index = 1; index < distinct.length; index += 1) {
    const [from, to] = [distinct[index - 1], distinct[index]];
    if (from === undefined || to === undefined) {
      continue;
    }
    heading = headingOf(from, to);
    const segment = distance(from, to);
    if (segment >= left) {
      return { ...towards(from, to, left), heading };
    }
    left -= segment;
  }
  return { ...(distinct.at(-1) ?? first), heading };
}

/**
 * The corners of a link drawn in steps from a handle on the right of one card to a handle on the
 * left of another, as React Flow's smooth steps: across halfway and then down when the second card
 * lies further right, else out by `offset` from each and around between them.
 */
export function stepRoute(source: Point, target: Point, offset: number): Point[] {
  if (target.x > source.x) {
    const middleX = (source.x + target.x) / 2;
    return [source, { x: middleX, y: source.y }, { x: middleX, y: target.y }, target];
  }
  const middleY = (source.y + target.y) / 2;
  return [
    source,
    { x: source.x + offset, y: source.y },
    { x: source.x + offset, y: middleY },
    { x: target.x - offset, y: middleY },
    { x: target.x - offset, y: target.y },
    target,
  ];
}

/** How long the path through `points` is. */
export function pathLength(points: readonly Point[]): number {
  return points.reduce(
    (length, point, index) => length + distance(points[index - 1] ?? point, point),
    0,
  );
}

function withoutRepeats(points: readonly Point[]): Point[] {
  return points.filter(
    (point, index) => index === 0 || distance(point, points[index - 1] ?? point) > 0,
  );
}

function headingOf(from: Point, to: Point): number {
  return (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
}

function distance(from: Point, to: Point): number {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

/** The point `length` from `from` on the way to `to`. */
function towards(from: Point, to: Point, length: number): Point {
  const whole = distance(from, to);
  return {
    x: from.x + ((to.x - from.x) * length) / whole,
    y: from.y + ((to.y - from.y) * length) / whole,
  };
}
