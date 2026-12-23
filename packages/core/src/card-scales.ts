/**
 * What cards can be rated on. Each scale is an ordered list of levels, lowest first, which a
 * workspace defines and its boards use, such as Low to Urgent for priority.
 */
export const CARD_SCALES = ["priority", "complexity"] as const;

export type CardScale = (typeof CARD_SCALES)[number];

/** What each scale is called, for people. */
export const SCALE_NAMES: Readonly<Record<CardScale, string>> = {
  priority: "Priority",
  complexity: "Complexity",
};

/**
 * The colors a level may have, by name: each theme decides how it shows them, so they stay
 * readable on its surfaces. Gray is the quiet one, for levels that don't need to stand out.
 */
export const LEVEL_COLORS = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "pink",
] as const;

export type LevelColor = (typeof LEVEL_COLORS)[number];

/** What each level color is called, for people. */
export const LEVEL_COLOR_NAMES: Readonly<Record<LevelColor, string>> = {
  gray: "Gray",
  red: "Red",
  orange: "Orange",
  yellow: "Yellow",
  green: "Green",
  teal: "Teal",
  blue: "Blue",
  purple: "Purple",
  pink: "Pink",
};

/** A level as a new workspace gets it. */
export interface DefaultLevel {
  readonly name: string;
  readonly color: LevelColor;
}

/** The levels a new workspace starts with, lowest first: priorities warm up towards Urgent. */
export const DEFAULT_LEVELS: Readonly<Record<CardScale, readonly DefaultLevel[]>> = {
  priority: [
    { name: "Low", color: "gray" },
    { name: "Medium", color: "yellow" },
    { name: "High", color: "orange" },
    { name: "Urgent", color: "red" },
  ],
  complexity: ["XS", "S", "M", "L", "XL"].map((name): DefaultLevel => ({ name, color: "gray" })),
};
