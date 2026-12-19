import type { Level } from "@kanbranch/api-client";

/** Where a level goes, as the move endpoint takes it: before `beforeId`, or last without it. */
export interface LevelPlacement {
  readonly levelId: string;
  readonly beforeId: string | undefined;
}

/**
 * Where `levelId` goes to move one place up or down its scale's list, lowest first, or undefined
 * at that end.
 *
 * @throws Error if the level is not among `levels`.
 */
export function neighborPlacement(
  levels: readonly Level[],
  levelId: string,
  direction: "up" | "down",
): LevelPlacement | undefined {
  const index = indexOfLevel(levels, levelId);
  if (direction === "up") {
    const above = levels[index - 1];
    return above === undefined ? undefined : { levelId, beforeId: above.id };
  }
  if (index === levels.length - 1) {
    return undefined;
  }
  return { levelId, beforeId: levels[index + 2]?.id };
}

/**
 * The level a deleted level's cards move to unless the viewer chooses another: the one below it,
 * else the one above, so they keep about the same rating. Null when it is the only level.
 *
 * @throws Error if the level is not among `levels`.
 */
export function defaultReplacement(levels: readonly Level[], levelId: string): string | null {
  const index = indexOfLevel(levels, levelId);
  return (levels[index - 1] ?? levels[index + 1])?.id ?? null;
}

function indexOfLevel(levels: readonly Level[], levelId: string): number {
  const index = levels.findIndex((level) => level.id === levelId);
  if (index === -1) {
    throw new Error(`Level ${levelId} is not on this scale.`);
  }
  return index;
}
