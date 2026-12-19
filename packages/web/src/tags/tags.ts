import type { BoardDetail, Card, Tag } from "@kanbranch/api-client";
import { tagNameProblem } from "@kanbranch/core";

/** The card's tags, by name, as its board lists them. */
export function tagsOf(board: BoardDetail, card: Card): Tag[] {
  return board.tags.filter((tag) => card.tagIds.includes(tag.id));
}

/**
 * The tags a card's form adds and removes, as tag ids. Kept apart from the ones the card has, so
 * what others tag it with meanwhile still shows and is left alone.
 */
export interface TagChanges {
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

export const NO_TAG_CHANGES: TagChanges = { added: [], removed: [] };

export function withTagAdded(changes: TagChanges, tagId: string): TagChanges {
  return {
    added: [...changes.added.filter((id) => id !== tagId), tagId],
    removed: changes.removed.filter((id) => id !== tagId),
  };
}

export function withTagRemoved(changes: TagChanges, tagId: string): TagChanges {
  return {
    added: changes.added.filter((id) => id !== tagId),
    removed: [...changes.removed.filter((id) => id !== tagId), tagId],
  };
}

/**
 * The ids of the tags `card` has once `changes` are made, by name as the board lists its tags.
 * Tags deleted meanwhile are left out.
 */
export function tagIdsWith(board: BoardDetail, card: Card, changes: TagChanges): string[] {
  const ids = new Set([...card.tagIds, ...changes.added]);
  for (const removed of changes.removed) {
    ids.delete(removed);
  }
  return board.tags.filter((tag) => ids.has(tag.id)).map((tag) => tag.id);
}

/** Whether two lists of tag ids hold the same tags, whatever their order. */
export function sameTags(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((id) => second.includes(id));
}

/**
 * The name a tag made from what was typed would have: `typed` trimmed, when it is a valid name
 * that none of `tags` has, whatever its case. Undefined otherwise.
 */
export function newTagName(typed: string, tags: readonly Tag[]): string | undefined {
  const name = typed.trim();
  if (tagNameProblem(name) !== undefined) {
    return undefined;
  }
  const lower = name.toLowerCase();
  return tags.some((tag) => tag.name.toLowerCase() === lower) ? undefined : name;
}

/** The board with `tag` among its tags, by name, as the API lists them. */
export function withTag(board: BoardDetail, tag: Tag): BoardDetail {
  const tags = [...board.tags.filter(({ id }) => id !== tag.id), tag].toSorted((first, second) =>
    first.name.toLowerCase().localeCompare(second.name.toLowerCase()),
  );
  return { ...board, tags };
}

/**
 * The ids of the tags a board's filter keeps, from the names in the URL, e.g. "bug,UI", whatever
 * their case. Names no tag has are left out.
 */
export function tagFilterOf(tags: readonly Tag[], param: string): ReadonlySet<string> {
  const names = new Set(
    param
      .split(",")
      .map((name) => name.trim().toLowerCase())
      .filter((name) => name !== ""),
  );
  return new Set(tags.filter((tag) => names.has(tag.name.toLowerCase())).map((tag) => tag.id));
}

/** The URL's form of a filter keeping `tagIds`: their names, by name, between commas. */
export function tagFilterParam(tags: readonly Tag[], tagIds: ReadonlySet<string>): string {
  return tags
    .filter((tag) => tagIds.has(tag.id))
    .map((tag) => tag.name)
    .join(",");
}

/** The filter keeping `tagIds`, with `tagId` among them when `kept`, else without it. */
export function withTagToggled(
  tagIds: ReadonlySet<string>,
  tagId: string,
  kept: boolean,
): ReadonlySet<string> {
  const toggled = new Set(tagIds);
  if (kept) {
    toggled.add(tagId);
  } else {
    toggled.delete(tagId);
  }
  return toggled;
}

/** Whether `card` passes a filter keeping `tagIds`: it has one of them, or there are none. */
export function passesTagFilter(card: Card, tagIds: ReadonlySet<string>): boolean {
  return tagIds.size === 0 || card.tagIds.some((id) => tagIds.has(id));
}

/** The board with only the cards that pass a filter keeping `tagIds`. */
export function withTagFilter(board: BoardDetail, tagIds: ReadonlySet<string>): BoardDetail {
  if (tagIds.size === 0) {
    return board;
  }
  return { ...board, cards: board.cards.filter((card) => passesTagFilter(card, tagIds)) };
}
