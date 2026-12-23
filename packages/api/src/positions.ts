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
 * `order` with `id` put right before `beforeId`, or last when `beforeId` is undefined. `order`
 * must not hold `id`.
 *
 * @returns The new order, or undefined when `beforeId` is not in `order`.
 */
export function orderWithBefore(
  order: readonly string[],
  id: string,
  beforeId: string | undefined,
): string[] | undefined {
  if (beforeId === undefined) {
    return [...order, id];
  }
  const index = order.indexOf(beforeId);
  return index === -1 ? undefined : order.toSpliced(index, 0, id);
}

/**
 * `ids` in the order given, followed by the rest of `order` in its own order.
 *
 * @throws Error if `ids` names an item that is not in `order`, or one twice.
 */
export function arrangedOrder(order: readonly string[], ids: readonly string[]): string[] {
  const known = new Set(order);
  const stranger = ids.find((id) => !known.has(id));
  if (stranger !== undefined) {
    throw new Error(`${stranger} is not among the items to arrange.`);
  }
  if (new Set(ids).size !== ids.length) {
    throw new Error("Each item can be arranged only once.");
  }
  const listed = new Set(ids);
  return [...ids, ...order.filter((id) => !listed.has(id))];
}
