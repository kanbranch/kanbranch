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
 * Which cards a board shows by their tags, as tag ids: those with any of `kept`, or every card
 * while it keeps none, leaving out those with any of `hidden`.
 */
export interface TagFilter {
  readonly kept: ReadonlySet<string>;
  readonly hidden: ReadonlySet<string>;
}

export const NO_TAG_FILTER: TagFilter = { kept: new Set(), hidden: new Set() };

/** The URL's form of a filter: the names of the tags it keeps and hides, between commas. */
export interface TagFilterParams {
  readonly tags: string;
  readonly withoutTags: string;
}

/** What a filter does with one tag's cards: keep them, hide them, or neither. */
export type TagFilterState = "kept" | "hidden" | "none";

/**
 * The filter the URL's names give, e.g. "bug,UI", whatever their case. Names no tag has are left
 * out, and a tag both kept and hidden is hidden.
 */
export function tagFilterOf(tags: readonly Tag[], params: TagFilterParams): TagFilter {
  const hidden = tagIdsNamed(tags, params.withoutTags);
  const kept = new Set([...tagIdsNamed(tags, params.tags)].filter((id) => !hidden.has(id)));
  return { kept, hidden };
}

function tagIdsNamed(tags: readonly Tag[], names: string): Set<string> {
  const lowerNames = new Set(
    names
      .split(",")
      .map((name) => name.trim().toLowerCase())
      .filter((name) => name !== ""),
  );
  return new Set(tags.filter((tag) => lowerNames.has(tag.name.toLowerCase())).map((tag) => tag.id));
}

/** The URL's form of `filter`, its tags by name as the board lists them. */
export function tagFilterParams(tags: readonly Tag[], filter: TagFilter): TagFilterParams {
  const namesOf = (ids: ReadonlySet<string>) =>
    tags
      .filter((tag) => ids.has(tag.id))
      .map((tag) => tag.name)
      .join(",");
  return { tags: namesOf(filter.kept), withoutTags: namesOf(filter.hidden) };
}

/** Whether `filter` leaves any card out. */
export function isTagFiltering(filter: TagFilter): boolean {
  return filter.kept.size > 0 || filter.hidden.size > 0;
}

export function tagFilterStateOf(filter: TagFilter, tagId: string): TagFilterState {
  if (filter.kept.has(tagId)) {
    return "kept";
  }
  return filter.hidden.has(tagId) ? "hidden" : "none";
}

/** `filter` doing `state` with the cards of `tagId`. */
export function withTagFilterState(
  filter: TagFilter,
  tagId: string,
  state: TagFilterState,
): TagFilter {
  const kept = new Set(filter.kept);
  const hidden = new Set(filter.hidden);
  kept.delete(tagId);
  hidden.delete(tagId);
  if (state === "kept") {
    kept.add(tagId);
  } else if (state === "hidden") {
    hidden.add(tagId);
  }
  return { kept, hidden };
}

/** What a filter does, for its button, e.g. "Filter by tag: bug, UI, not docs". */
export function tagFilterLabel(tags: readonly Tag[], filter: TagFilter): string {
  const kept = tags.filter((tag) => filter.kept.has(tag.id)).map((tag) => tag.name);
  const hidden = tags.filter((tag) => filter.hidden.has(tag.id)).map((tag) => `not ${tag.name}`);
  const named = [...kept, ...hidden];
  return named.length > 0 ? `Filter by tag: ${named.join(", ")}` : "Filter by tag";
}

/** Whether `filter` shows `card`. */
export function passesTagFilter(card: Card, filter: TagFilter): boolean {
  const kept = filter.kept.size === 0 || card.tagIds.some((id) => filter.kept.has(id));
  return kept && !card.tagIds.some((id) => filter.hidden.has(id));
}

/** The board with only the cards `filter` shows. */
export function withTagFilter(board: BoardDetail, filter: TagFilter): BoardDetail {
  if (!isTagFiltering(filter)) {
    return board;
  }
  return { ...board, cards: board.cards.filter((card) => passesTagFilter(card, filter)) };
}

/** The tags whose name has `typed` in it, whatever its case, in their order. */
export function tagsMatching(tags: readonly Tag[], typed: string): Tag[] {
  const lower = typed.trim().toLowerCase();
  return tags.filter((tag) => tag.name.toLowerCase().includes(lower));
}
