/**
 * What cards can be rated on. Each scale is an ordered list of levels, lowest first, which a
 * workspace defines and its boards use, such as Low to Urgent for priority.
 */
export const CARD_SCALES = ["priority", "complexity"] as const;

export type CardScale = (typeof CARD_SCALES)[number];

/** The levels a new workspace starts with, lowest first. */
export const DEFAULT_LEVELS: Readonly<Record<CardScale, readonly string[]>> = {
  priority: ["Low", "Medium", "High", "Urgent"],
  complexity: ["XS", "S", "M", "L", "XL"],
};
