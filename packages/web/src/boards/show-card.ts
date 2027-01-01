import type { Point, Rect } from "@/components/window-position";

/** How long a card that was just shown stays outlined, for the eye to find it. */
const SHOWN_MS = 1600;

const shownTimers = new WeakMap<HTMLElement, number>();

/** Whether the viewer is fine with the page moving by itself, e.g. scrolling smoothly. */
export function motionAllowed(): boolean {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Focuses `focusTarget` without scrolling and outlines `card` for a moment. Bringing the card
 * into sight is the caller's.
 */
export function pointOutCard(card: HTMLElement, focusTarget: HTMLElement): void {
  focusTarget.focus({ preventScroll: true });
  outlineCard(card);
}

/**
 * Outlines `card` until the returned function is called, which lets the outline fade as
 * `outlineCard`'s does, e.g. while the window that showed the card stays open.
 */
export function holdOutline(card: HTMLElement): () => void {
  window.clearTimeout(shownTimers.get(card));
  card.setAttribute("data-shown", HELD);
  return () => {
    if (card.getAttribute("data-shown") === HELD) {
      outlineCard(card);
    }
  };
}

/** The `data-shown` of a card outlined until let go, which index.css keeps from fading. */
const HELD = "held";

/**
 * Outlines `card` for a moment, through its `data-shown` attribute, which index.css styles, and
 * leaves the focus where it is, e.g. in the field a new card was typed in.
 */
export function outlineCard(card: HTMLElement): void {
  window.clearTimeout(shownTimers.get(card));
  card.removeAttribute("data-shown");
  // Reading the layout in between starts the fading again on a card that was still outlined.
  void card.offsetWidth;
  card.setAttribute("data-shown", "");
  shownTimers.set(
    card,
    window.setTimeout(() => card.removeAttribute("data-shown"), SHOWN_MS),
  );
}

/**
 * Where to move the middle of `card` so that it shows in `area` clear of `windowBox`, all boxes
 * on the screen: undefined when it already does. It goes to the middle of a part of `area` beside
 * the window, the nearest to it among those it fits in, else the roomiest. Without a window, or
 * with one over all of `area`, it goes to the middle of `area`.
 */
export function clearSpot(area: Rect, windowBox: Rect | undefined, card: Rect): Point | undefined {
  const avoided = avoidable(area, windowBox);
  if (showsClear(area, avoided, card)) {
    return undefined;
  }
  const parts =
    avoided === undefined ? [area] : [...sidesOf(area, avoided), ...endsOf(area, avoided)];
  return middleOf(bestPart(parts, card));
}

/**
 * Where to move the middle of `card`, about to show `scale` times as big around its middle, so
 * that it shows in `area` clear of `windowBox`, as `clearSpot` says: where it is when only its size
 * changes, and undefined when neither does.
 */
export function revealSpot(
  area: Rect,
  windowBox: Rect | undefined,
  card: Rect,
  scale: number,
): Point | undefined {
  const middle = middleOf(card);
  const width = card.width * scale;
  const height = card.height * scale;
  const grown = { x: middle.x - width / 2, y: middle.y - height / 2, width, height };
  return clearSpot(area, windowBox, grown) ?? (scale === 1 ? undefined : middle);
}

/** The least zoom at which a zoomable view shows a card for reading, room allowing. */
const READING_ZOOM = 0.9;
/** The least zoom at which a zoomable view shows a card, to fit it beside a window. */
const LEAST_REVEAL_ZOOM = 0.5;
/** The room a card keeps on each side of the part beside a window it shows in. */
const REVEAL_MARGIN_PX = 16;

/**
 * The zoom at which a zoomable view, now at `zoom`, shows a card `cardWidth` wide at a zoom of 1 in
 * `area` beside `windowBox`: close enough to read it, and far enough for it to fit beside the
 * window, the second winning down to a zoom of `LEAST_REVEAL_ZOOM`, and else the one it has.
 */
export function revealZoom(
  area: Rect,
  windowBox: Rect | undefined,
  cardWidth: number,
  zoom: number,
): number {
  const avoided = avoidable(area, windowBox);
  const room =
    avoided === undefined
      ? Number.POSITIVE_INFINITY
      : Math.max(...sidesOf(area, avoided).map(({ width }) => width)) - 2 * REVEAL_MARGIN_PX;
  const fitting = Math.max(room, 0) / cardWidth;
  return clamp(zoom, Math.min(READING_ZOOM, fitting), Math.max(fitting, LEAST_REVEAL_ZOOM));
}

/**
 * How far to move `card` sideways, for views that only scroll that way, so that it shows in
 * `area` clear of `windowBox`, as `clearSpot` does: 0 when it already does, and to the left or
 * right of the window otherwise.
 */
export function clearShift(area: Rect, windowBox: Rect | undefined, card: Rect): number {
  const avoided = avoidable(area, windowBox);
  if (showsClear(area, avoided, card)) {
    return 0;
  }
  const parts = avoided === undefined ? [area] : sidesOf(area, avoided);
  return middleOf(bestPart(parts, card)).x - middleOf(card).x;
}

/**
 * `windowBox`, unless it leaves no room around it in `area`, as a maximized one: cards then go
 * where they show once it is gone.
 */
function avoidable(area: Rect, windowBox: Rect | undefined): Rect | undefined {
  if (windowBox === undefined) {
    return undefined;
  }
  const leavesRoom =
    sidesOf(area, windowBox).some(({ width }) => width > 2 * REVEAL_MARGIN_PX) ||
    endsOf(area, windowBox).some(({ height }) => height > 2 * REVEAL_MARGIN_PX);
  return leavesRoom ? windowBox : undefined;
}

function showsClear(area: Rect, windowBox: Rect | undefined, card: Rect): boolean {
  return holds(area, card) && (windowBox === undefined || !overlap(windowBox, card));
}

/** The parts of `area` left and right of `windowBox`, maybe empty. */
function sidesOf(area: Rect, windowBox: Rect): Rect[] {
  const right = area.x + area.width;
  const windowLeft = clamp(windowBox.x, area.x, right);
  const windowRight = clamp(windowBox.x + windowBox.width, area.x, right);
  return [
    { x: area.x, y: area.y, width: windowLeft - area.x, height: area.height },
    { x: windowRight, y: area.y, width: right - windowRight, height: area.height },
  ];
}

/** The parts of `area` above and below `windowBox`, maybe empty. */
function endsOf(area: Rect, windowBox: Rect): Rect[] {
  const bottom = area.y + area.height;
  const windowTop = clamp(windowBox.y, area.y, bottom);
  const windowBottom = clamp(windowBox.y + windowBox.height, area.y, bottom);
  return [
    { x: area.x, y: area.y, width: area.width, height: windowTop - area.y },
    { x: area.x, y: windowBottom, width: area.width, height: bottom - windowBottom },
  ];
}

/** The part `card` fits in nearest to it, else the one with the most room for it. */
function bestPart(parts: readonly Rect[], card: Rect): Rect {
  const fitting = parts.filter((part) => roomFor(card, part) >= 0);
  if (fitting.length === 0) {
    return parts.reduce((chosen, part) =>
      roomFor(card, part) > roomFor(card, chosen) ? part : chosen,
    );
  }
  const spot = middleOf(card);
  return fitting.reduce((chosen, part) =>
    distance(middleOf(part), spot) < distance(middleOf(chosen), spot) ? part : chosen,
  );
}

/** How much room `part` leaves around `card` in its tightest direction, below 0 when too small. */
function roomFor(card: Rect, part: Rect): number {
  return Math.min(part.width - card.width, part.height - card.height);
}

function holds(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

function overlap(one: Rect, other: Rect): boolean {
  return (
    one.x < other.x + other.width &&
    other.x < one.x + one.width &&
    one.y < other.y + other.height &&
    other.y < one.y + one.height
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function middleOf(box: Rect): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function distance(from: Point, to: Point): number {
  return Math.hypot(to.x - from.x, to.y - from.y);
}
