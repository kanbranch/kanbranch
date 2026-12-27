import {
  type BoardDetail,
  type Card,
  type CardScale,
  type Column,
  toApiCondition,
  type UnlockCondition,
} from "@kanbranch/api-client";
import { referencedCards, removeCard } from "@kanbranch/core";
import { NO_TAG_CHANGES, sameTags, type TagChanges, tagIdsWith } from "@/tags/tags";
import { withLocks } from "./board-locks";
import { levelIdsOf } from "./card-levels";
import type { CardPlacement } from "./card-moves";
import { withDependency, withoutDependency } from "./dependency-edits";
import {
  NO_PREREQUISITE_CHANGES,
  type PrerequisiteChanges,
  prerequisiteIdsWith,
  unsavedPrerequisites,
  withAdded,
  withRemoved,
} from "./prerequisite-edits";
import {
  chosenRule,
  isSameRule,
  type RuleDraft,
  ruleDraftOf,
  withoutPrerequisite,
  withPrerequisite,
} from "./rule-draft";
import { prerequisiteIdsOf } from "./unlock-rules";

/** The longest card title the API takes. */
export const MAX_TITLE_LENGTH = 500;

/** The longest card description the API takes. */
export const MAX_DESCRIPTION_LENGTH = 20_000;

/** A card as its form edits it. */
export interface CardDraft {
  readonly title: string;
  readonly description: string;
  /** The column it is to be in. */
  readonly columnId: string;
  /** Its level id for each scale, or null for none. */
  readonly levels: Readonly<Record<CardScale, string | null>>;
  readonly prerequisites: PrerequisiteChanges;
  readonly rule: RuleDraft;
  readonly tags: TagChanges;
}

/** What a card update sends: only what changes. */
export interface CardChanges {
  readonly title?: string;
  readonly description?: string;
  /** Null goes back to the default rule: every prerequisite done. */
  readonly unlockCondition?: UnlockCondition | null;
  /** Null for none. */
  readonly priorityId?: string | null;
  /** Null for none. */
  readonly complexityId?: string | null;
  /** Every tag the card is to have, replacing those it has. */
  readonly tagIds?: string[];
  /**
   * Every card it is to require, replacing those it requires. Those it no longer requires leave
   * its rule, unless `unlockCondition` sets it.
   */
  readonly prerequisiteIds?: string[];
}

/** What saving a card's form does: one update of the card, its prerequisites included. */
export interface CardEdit {
  readonly cardId: string;
  readonly changes: CardChanges;
  /**
   * The card's revision the changes were made on, when they replace its title, description or
   * rule: the API saves nothing if they changed since. Undefined saves over them.
   */
  readonly revision?: string | undefined;
}

/** A new card, added last in its column. */
export interface NewCard {
  readonly columnId: string;
  readonly title: string;
  /** Tags it starts with, such as those a filter keeps, so it shows. */
  readonly tagIds?: readonly string[];
}

/** Stands in for a new card's id in `columnId` until the API answers with the real one. */
export function pendingCardId(columnId: string): string {
  return `pending-card-${columnId}`;
}

/** Whether `cardId` is a stand-in for a card the API is still creating. */
export function isPendingCard(cardId: string): boolean {
  return cardId.startsWith("pending-card-");
}

/** What people call `card`, as #12, or undefined for a stand-in, which has no number yet. */
export function cardNumberText(card: Card): string | undefined {
  return isPendingCard(card.id) ? undefined : `#${card.number}`;
}

/** The card's number and title, as #12 Write the docs, or only its title while it has no number. */
export function cardLabel(card: Card): string {
  const number = cardNumberText(card);
  return number === undefined ? card.title : `${number} ${card.title}`;
}

/**
 * Where a new card goes when no lane says: the column `chosenId` while it is still on the
 * board, else the first not-started column, else the first, those the view hides (`hidden`)
 * last. Undefined on a board without columns.
 */
export function columnForNewCard(
  board: BoardDetail,
  chosenId?: string,
  hidden: ReadonlySet<string> = new Set(),
): Column | undefined {
  const shown = board.columns.filter(({ id }) => !hidden.has(id));
  return (
    board.columns.find((column) => column.id === chosenId) ??
    shown.find((column) => column.category === "not_started") ??
    shown[0] ??
    board.columns.find((column) => column.category === "not_started") ??
    board.columns[0]
  );
}

export function cardDraftOf(board: BoardDetail, card: Card): CardDraft {
  return {
    title: card.title,
    description: card.description,
    columnId: card.columnId,
    levels: levelIdsOf(card),
    prerequisites: NO_PREREQUISITE_CHANGES,
    rule: ruleDraftOf(card.unlockCondition, prerequisiteIdsOf(board, card.id)),
    tags: NO_TAG_CHANGES,
  };
}

/**
 * The column the form shows: the one chosen in it, while it is still on the board, or else the
 * card's own now, so a move by others meanwhile shows.
 */
export function shownColumnId(
  board: BoardDetail,
  opened: CardDraft,
  draft: CardDraft,
  card: Card,
): string {
  const chosen = draft.columnId !== opened.columnId;
  return chosen && board.columns.some(({ id }) => id === draft.columnId)
    ? draft.columnId
    : card.columnId;
}

/**
 * Where saving the form moves its card: last in the column chosen in it, in the viewer's order,
 * or undefined when it chose none, or the card is in it already.
 */
export function cardPlacement(
  board: BoardDetail,
  card: Card,
  opened: CardDraft,
  draft: CardDraft,
): CardPlacement | undefined {
  const columnId = shownColumnId(board, opened, draft, card);
  return columnId === card.columnId
    ? undefined
    : { cardId: card.id, columnId, beforeId: undefined };
}

/**
 * The levels the form shows: each one edited here as the draft has it, the others as the card has
 * them now, so a level others changed or deleted meanwhile shows as it is. Saving sends only the
 * edited ones.
 */
export function shownLevels(
  opened: CardDraft,
  draft: CardDraft,
  card: Card,
): Record<CardScale, string | null> {
  const now = levelIdsOf(card);
  return {
    priority:
      draft.levels.priority === opened.levels.priority ? now.priority : draft.levels.priority,
    complexity:
      draft.levels.complexity === opened.levels.complexity
        ? now.complexity
        : draft.levels.complexity,
  };
}

/** `draft` with the card requiring `cardId` too, and its rule following. */
export function withPrerequisiteAdded(draft: CardDraft, cardId: string): CardDraft {
  return {
    ...draft,
    prerequisites: withAdded(draft.prerequisites, cardId),
    rule: withPrerequisite(draft.rule, cardId),
  };
}

/** `draft` with the card no longer requiring `cardId`, which also leaves its rule. */
export function withPrerequisiteRemoved(draft: CardDraft, cardId: string): CardDraft {
  return {
    ...draft,
    prerequisites: withRemoved(draft.prerequisites, cardId),
    rule: withoutPrerequisite(draft.rule, cardId),
  };
}

/**
 * The rule the card keeps while nobody edits it: the one its form opened with, less the
 * prerequisites `draft` removes, which the API takes out by itself.
 */
export function keptRule(opened: CardDraft, draft: CardDraft): RuleDraft {
  return draft.prerequisites.removed.reduce(
    (rule, cardId) => withoutPrerequisite(rule, cardId),
    opened.rule,
  );
}

/**
 * What saving `draft` does to `cardId` on the board as it is now, or undefined when there is
 * nothing to save.
 *
 * @param revision The card's revision `opened` was read at, sent with a change to its title,
 *   description or rule so the API refuses it over someone else's. Undefined saves over theirs.
 */
export function cardEdit(
  board: BoardDetail,
  cardId: string,
  opened: CardDraft,
  draft: CardDraft,
  revision?: string,
): CardEdit | undefined {
  const links = unsavedPrerequisites(board, cardId, draft.prerequisites);
  const linksChange = links.added.length + links.removed.length > 0;
  const tagged = withTagChanges(cardChanges(opened, draft), board, cardId, draft.tags);
  const changes = linksChange
    ? { ...tagged, prerequisiteIds: prerequisiteIdsWith(board, cardId, draft.prerequisites) }
    : tagged;
  if (changes === undefined) {
    return undefined;
  }
  const replacesText =
    changes.title !== undefined ||
    changes.description !== undefined ||
    changes.unlockCondition !== undefined;
  return { cardId, changes, ...(replacesText && { revision }) };
}

/**
 * What `draft` changes in the card itself since its form opened with `opened`, with the title
 * trimmed as the API stores it, or undefined when nothing changes, since the API refuses empty
 * updates.
 */
export function cardChanges(opened: CardDraft, draft: CardDraft): CardChanges | undefined {
  const title = draft.title.trim();
  const changes: CardChanges = {
    ...(title !== opened.title && { title }),
    ...(draft.description !== opened.description && { description: draft.description }),
    ...(draft.levels.priority !== opened.levels.priority && {
      priorityId: draft.levels.priority,
    }),
    ...(draft.levels.complexity !== opened.levels.complexity && {
      complexityId: draft.levels.complexity,
    }),
    ...(!isSameRule(keptRule(opened, draft), draft.rule) && {
      unlockCondition: chosenRule(draft.rule),
    }),
  };
  return Object.keys(changes).length === 0 ? undefined : changes;
}

/**
 * `changes` with the tags `tagChanges` give the card on the board as it is now, when that differs
 * from those it has, so others' tags meanwhile stay.
 */
function withTagChanges(
  changes: CardChanges | undefined,
  board: BoardDetail,
  cardId: string,
  tagChanges: TagChanges,
): CardChanges | undefined {
  const card = board.cards.find(({ id }) => id === cardId);
  if (card === undefined || tagChanges === NO_TAG_CHANGES) {
    return changes;
  }
  const tagIds = tagIdsWith(board, card, tagChanges);
  return sameTags(tagIds, card.tagIds) ? changes : { ...changes, tagIds };
}

/**
 * The board with a stand-in for `card` last in its column, as the API will add it. A new card
 * requires nothing, so it starts unlocked.
 */
export function withCardAdded(board: BoardDetail, card: NewCard): BoardDetail {
  const now = new Date().toISOString();
  const pending: Card = {
    id: pendingCardId(card.columnId),
    // The API picks it; `cardNumberText` hides it meanwhile.
    number: 0,
    boardId: board.id,
    columnId: card.columnId,
    title: card.title.trim(),
    description: "",
    position: "",
    arrivedAt: now,
    unlockCondition: null,
    locked: false,
    // The API gives it; nothing edits a stand-in.
    revision: "",
    priorityId: null,
    complexityId: null,
    tagIds: board.tags.filter(({ id }) => card.tagIds?.includes(id)).map(({ id }) => id),
    treeSpot: null,
    // The API names who added it once it answers.
    createdBy: null,
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  };
  return { ...board, cards: [...board.cards, pending] };
}

/**
 * The board after `changes` to a card, which changed now, with locks recomputed the way the API
 * will.
 *
 * @throws Error if the card is not on the board.
 */
export function withCardChanged(
  board: BoardDetail,
  cardId: string,
  changes: CardChanges,
): BoardDetail {
  if (!board.cards.some((card) => card.id === cardId)) {
    throw new Error(`Card ${cardId} is not on board ${board.id}.`);
  }
  const updatedAt = new Date().toISOString();
  const cards = board.cards.map((card) =>
    card.id === cardId ? { ...card, ...changes, updatedAt } : card,
  );
  return withLocks({ ...board, cards });
}

/**
 * The board after `edit`, the way the API makes it: the card's links first, the ones it drops
 * leaving its rule, then the rest, a rule it sets included.
 *
 * @throws Error if the card is not on the board.
 */
export function withCardEdited(board: BoardDetail, { cardId, changes }: CardEdit): BoardDetail {
  const { prerequisiteIds, ...cardFields } = changes;
  let edited = board;
  if (prerequisiteIds !== undefined) {
    const current = prerequisiteIdsOf(board, cardId);
    for (const prerequisiteId of prerequisiteIds.filter((id) => !current.includes(id))) {
      edited = withDependency(edited, { prerequisiteId, dependentId: cardId });
    }
    for (const prerequisiteId of current.filter((id) => !prerequisiteIds.includes(id))) {
      edited = withoutDependency(edited, { prerequisiteId, dependentId: cardId });
    }
  }
  return withCardChanged(edited, cardId, cardFields);
}

/**
 * The board after deleting `cardId`, the way the API deletes it: its dependencies go, the
 * cards that required it drop it from their rules, and locks are recomputed.
 *
 * @throws Error if a card sits in a column that is not on the board.
 */
export function withoutCard(board: BoardDetail, cardId: string): BoardDetail {
  const cards = board.cards
    .filter((card) => card.id !== cardId)
    .map((card) => {
      const rule = card.unlockCondition;
      if (rule === null || !referencedCards(rule).has(cardId)) {
        return card;
      }
      return { ...card, unlockCondition: toApiCondition(removeCard(rule, cardId)) };
    });
  const dependencies = board.dependencies.filter(
    (edge) => edge.prerequisiteId !== cardId && edge.dependentId !== cardId,
  );
  return withLocks({ ...board, cards, dependencies });
}

/** How many other cards on the board require any of `cardIds`. */
export function dependentCount(board: BoardDetail, cardIds: readonly string[]): number {
  const required = new Set(cardIds);
  return new Set(
    board.dependencies
      .filter((edge) => required.has(edge.prerequisiteId) && !required.has(edge.dependentId))
      .map((edge) => edge.dependentId),
  ).size;
}

/** What deleting `cardIds` does to the cards that require them, and how to get them back. */
export function deletionText(board: BoardDetail, cardIds: readonly string[]): string {
  const them = cardIds.length === 1 ? "it" : "them";
  const count = dependentCount(board, cardIds);
  const effect =
    count === 0
      ? `No other card requires ${them}.`
      : `${count === 1 ? "1 card requires" : `${count} cards require`} ${them} and will stop waiting on ${them}.`;
  return `${effect} You can restore ${them} from the board's history.`;
}
