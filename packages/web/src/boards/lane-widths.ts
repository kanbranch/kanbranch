/** The widths the viewer gave a board's columns, in px, by column id. Others keep the default. */
export type LaneWidths = Readonly<Record<string, number>>;

/** The narrowest and widest a column can be made, in px. */
export interface WidthLimits {
  readonly min: number;
  readonly max: number;
}

/** How far an arrow key moves a column's edge, in px. */
const KEY_STEP = 16;

/** `width`, rounded to a whole pixel and kept within `limits`. */
export function clampWidth(width: number, { min, max }: WidthLimits): number {
  return Math.round(Math.min(Math.max(width, min), max));
}

/**
 * The widths with one column's changed, or taken back to the default when `width` is undefined.
 * Columns that are no longer among `columnIds`, such as deleted ones, are forgotten.
 */
export function withLaneWidth(
  widths: LaneWidths,
  columnIds: readonly string[],
  columnId: string,
  width: number | undefined,
): LaneWidths {
  const kept = Object.entries(widths).filter(([id]) => id !== columnId && columnIds.includes(id));
  return Object.fromEntries(width === undefined ? kept : [...kept, [columnId, Math.round(width)]]);
}

/**
 * The width a key on a column's edge gives it: the arrows move the edge, Home and End take it to
 * the limits. Undefined for other keys.
 */
export function widthAfterKey(width: number, key: string, limits: WidthLimits): number | undefined {
  switch (key) {
    case "ArrowLeft":
      return clampWidth(width - KEY_STEP, limits);
    case "ArrowRight":
      return clampWidth(width + KEY_STEP, limits);
    case "Home":
      return limits.min;
    case "End":
      return limits.max;
    default:
      return undefined;
  }
}

/** The widths as `localStorage` keeps them: JSON, with anything but positive numbers left out. */
export function laneWidthsFromStorage(stored: string | null): LaneWidths {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored ?? "{}");
  } catch {
    // Written by something else, or by hand: the columns start over at the default.
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(parsed).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0,
    ),
  );
}

export function storedLaneWidths(widths: LaneWidths): string {
  return JSON.stringify(widths);
}
