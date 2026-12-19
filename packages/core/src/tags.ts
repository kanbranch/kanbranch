import { LEVEL_COLORS, type LevelColor } from "./card-scales";

/** The longest a tag's name may be. */
export const TAG_NAME_MAX_LENGTH = 40;

/**
 * Why `name`, trimmed already, can't name a tag, in words, or undefined when it can. Commas
 * separate tags where people write several at once, as in a board's filter.
 */
export function tagNameProblem(name: string): string | undefined {
  if (name === "") {
    return "Give the tag a name.";
  }
  if (name.length > TAG_NAME_MAX_LENGTH) {
    return `Keep it to ${TAG_NAME_MAX_LENGTH} characters.`;
  }
  if (name.includes(",")) {
    return "Tag names can't hold commas.";
  }
  return undefined;
}

/**
 * The color a new tag gets, given those of the tags there are: of the colors but gray, the first
 * that the fewest of them have, so tags start out apart.
 */
export function nextTagColor(used: readonly LevelColor[]): LevelColor {
  const counts = new Map<LevelColor, number>();
  for (const color of used) {
    counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  const countOf = (color: LevelColor) => counts.get(color) ?? 0;
  const colors = LEVEL_COLORS.filter((color) => color !== "gray");
  return colors.reduce((best, color) => (countOf(color) < countOf(best) ? color : best));
}
