/** A spot on the screen, in px from its top left corner. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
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

/** Between 0 and `max`, or 0 when there is no room: a window's top left corner matters most. */
function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}
