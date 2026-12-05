import { generateKeyBetween } from "fractional-indexing";

export interface Positioned {
  readonly id: string;
  readonly position: string;
}

/**
 * Sort key that places an item right before `beforeId`, or after every sibling when
 * `beforeId` is undefined. Only the moved item changes; its siblings keep their keys.
 *
 * `siblings` must be sorted by position and must not contain the item being placed.
 *
 * @returns The new key, or `undefined` when `beforeId` is not one of `siblings`.
 */
export function positionBefore(
  siblings: readonly Positioned[],
  beforeId: string | undefined,
): string | undefined {
  if (beforeId === undefined) {
    return generateKeyBetween(siblings.at(-1)?.position ?? null, null);
  }
  const index = siblings.findIndex((sibling) => sibling.id === beforeId);
  const next = siblings[index];
  if (next === undefined) {
    return undefined;
  }
  return generateKeyBetween(siblings[index - 1]?.position ?? null, next.position);
}

/** Gives each item a key, in the order given. */
export function withSequentialPositions<Item>(
  items: readonly Item[],
): (Item & { position: string })[] {
  let previous: string | null = null;
  return items.map((item) => {
    previous = generateKeyBetween(previous, null);
    return { ...item, position: previous };
  });
}
