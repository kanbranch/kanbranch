/** A spot on the screen, in px from its top left corner. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A box on the screen: its top left corner and its size. */
export interface Rect extends Point, Size {}

/** The edges of a box that a handle moves: -1 is left or top, 1 right or bottom, 0 neither. */
export interface Side {
  readonly x: -1 | 0 | 1;
  readonly y: -1 | 0 | 1;
}

/** Whether two boxes, or their absence, are the same. */
export function sameRect(first: Rect | undefined, second: Rect | undefined): boolean {
  return (
    first === second ||
    (first !== undefined &&
      second !== undefined &&
      first.x === second.x &&
      first.y === second.y &&
      first.width === second.width &&
      first.height === second.height)
  );
}

/** The spot nearest to `point` where a window of `size` is wholly on the screen. */
export function keptOnScreen(point: Point, size: Size, screen: Size): Point {
  return {
    x: clamp(point.x, screen.width - size.width),
    y: clamp(point.y, screen.height - size.height),
  };
}

/**
 * Where a window opens: centered across the content area, `offsetTop` below the area's top, or
 * the screen's where the page is scrolled past it.
 */
export function openingPosition(
  area: Pick<DOMRect, "left" | "top" | "width">,
  offsetTop: number,
  size: Size,
  screen: Size,
): Point {
  const centered = {
    x: Math.round(area.left + (area.width - size.width) / 2),
    y: Math.max(area.top, 0) + offsetTop,
  };
  return keptOnScreen(centered, size, screen);
}

/**
 * The box of a maximized window: as wide as the content area and as tall as the screen, `inset`
 * from their edges.
 */
export function maximizedRect(
  area: Pick<DOMRect, "left" | "width">,
  inset: number,
  screen: Size,
): Rect {
  return {
    x: area.left + inset,
    y: inset,
    width: Math.max(0, area.width - 2 * inset),
    height: Math.max(0, screen.height - 2 * inset),
  };
}

/**
 * `rect` with its edges on `side` moved by `by`, while the opposite ones stay put. They stop at
 * the screen's edges, and where the box would get smaller than `min`, or than it is already.
 */
export function resizedRect(rect: Rect, side: Side, by: Point, min: Size, screen: Size): Rect {
  const across = resizedSpan(rect.x, rect.width, side.x, by.x, min.width, screen.width);
  const down = resizedSpan(rect.y, rect.height, side.y, by.y, min.height, screen.height);
  return { x: across.start, y: down.start, width: across.length, height: down.length };
}

/** One direction of `resizedRect`: where the box starts, and how far it goes. */
function resizedSpan(
  start: number,
  length: number,
  side: Side["x"],
  by: number,
  min: number,
  max: number,
): { start: number; length: number } {
  const end = start + length;
  const least = Math.min(min, length);
  if (side === 1) {
    return { start, length: Math.max(least, Math.min(end + by, max) - start) };
  }
  if (side === -1) {
    const moved = Math.min(end - least, Math.max(start + by, 0));
    return { start: moved, length: end - moved };
  }
  return { start, length };
}

/** Between 0 and `max`, or 0 when there is no room: a window's top left corner matters most. */
function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}
