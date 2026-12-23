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

/**
 * Sort key that puts an item back where `position` had it: that key, or one right after the
 * sibling that took it meanwhile. `siblings` must be sorted by position.
 */
export function positionAgain(siblings: readonly Positioned[], position: string): string {
  if (!siblings.some((sibling) => sibling.position === position)) {
    return position;
  }
  const next = siblings.find((sibling) => sibling.position > position);
  return generateKeyBetween(position, next?.position ?? null);
}

/**
 * Gives each item a key, in the order given.
 *
 * @param after The key every new one comes after, e.g. the last one siblings hold, so writing
 *   them never takes a key still in use. Null starts from the first key.
 */
export function withSequentialPositions<Item>(
  items: readonly Item[],
  after: string | null = null,
): (Item & { position: string })[] {
  let previous = after;
  return items.map((item) => {
    previous = generateKeyBetween(previous, null);
    return { ...item, position: previous };
  });
}

/**
 * New keys for `siblings` in the order `ids` gives, followed by the siblings it leaves out in
 * their own order. All come after the siblings' last key, so they can be written one by one.
 *
 * `siblings` must be sorted by position.
 *
 * @throws Error if `ids` names an item that is not among `siblings`, or one twice.
 */
export function arrangedPositions(
  siblings: readonly Positioned[],
  ids: readonly string[],
): Positioned[] {
  const known = new Set(siblings.map((sibling) => sibling.id));
  const stranger = ids.find((id) => !known.has(id));
  if (stranger !== undefined) {
    throw new Error(`${stranger} is not among the siblings to arrange.`);
  }
  if (new Set(ids).size !== ids.length) {
    throw new Error("Each sibling can be arranged only once.");
  }
  const listed = new Set(ids);
  const order = [...ids, ...siblings.map(({ id }) => id).filter((id) => !listed.has(id))];
  return withSequentialPositions(
    order.map((id) => ({ id })),
    siblings.at(-1)?.position ?? null,
  );
}
