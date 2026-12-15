import {
  type BoardDetail,
  type Card,
  type Column,
  toApiCondition,
  type UnlockCondition,
} from "@kanbranch/api-client";
import { referencedCards, removeCard } from "@kanbranch/core";
import { withLocks } from "./board-locks";
import { chosenRule, isSameRule, type RuleDraft, ruleDraftOf } from "./rule-draft";
import { prerequisiteIdsOf } from "./unlock-rules";

/** The longest card title the API takes. */
export const MAX_TITLE_LENGTH = 500;

/** The longest card description the API takes. */
export const MAX_DESCRIPTION_LENGTH = 20_000;

/** A card as its form edits it. */
export interface CardDraft {
  readonly title: string;
  readonly description: string;
  readonly rule: RuleDraft;
}

/** What a card update sends: only what changes. */
export interface CardChanges {
  readonly title?: string;
  readonly description?: string;
  /** Null goes back to the default rule: every prerequisite done. */
  readonly unlockCondition?: UnlockCondition | null;
}

/** A new card, added last in its column. */
export interface NewCard {
  readonly columnId: string;
  readonly title: string;
}

/** Stands in for a new card's id in `columnId` until the API answers with the real one. */
export function pendingCardId(columnId: string): string {
  return `pending-card-${columnId}`;
}

/** Whether `cardId` is a stand-in for a card the API is still creating. */
export function isPendingCard(cardId: string): boolean {
  return cardId.startsWith("pending-card-");
}

/**
 * Where a new card goes when no lane says: the column `chosenId` while it is still on the
 * board, else the first not-started column, else the first. Undefined on a board without
 * columns.
 */
export function columnForNewCard(board: BoardDetail, chosenId?: string): Column | undefined {
  return (
    board.columns.find((column) => column.id === chosenId) ??
    board.columns.find((column) => column.category === "not_started") ??
    board.columns[0]
  );
}

export function cardDraftOf(board: BoardDetail, card: Card): CardDraft {
  return {
    title: card.title,
    description: card.description,
    rule: ruleDraftOf(card.unlockCondition, prerequisiteIdsOf(board, card.id)),
  };
}

/**
 * What `draft` changes in the card its form opened with, `opened`, with the title trimmed as the
 * API stores it, or undefined when nothing changes, since the API refuses empty updates.
 */
export function cardChanges(opened: CardDraft, draft: CardDraft): CardChanges | undefined {
  const title = draft.title.trim();
  const changes: CardChanges = {
    ...(title !== opened.title && { title }),
    ...(draft.description !== opened.description && { description: draft.description }),
    ...(!isSameRule(opened.rule, draft.rule) && { unlockCondition: chosenRule(draft.rule) }),
  };
  return Object.keys(changes).length === 0 ? undefined : changes;
}

/**
 * The board with a stand-in for `card` last in its column, as the API will add it. A new card
 * requires nothing, so it starts unlocked.
 */
export function withCardAdded(board: BoardDetail, card: NewCard): BoardDetail {
  const now = new Date().toISOString();
  const pending: Card = {
    id: pendingCardId(card.columnId),
    boardId: board.id,
    columnId: card.columnId,
    title: card.title.trim(),
    description: "",
    position: "",
    unlockCondition: null,
    locked: false,
    createdAt: now,
    updatedAt: now,
  };
  return { ...board, cards: [...board.cards, pending] };
}

/**
 * The board after `changes` to a card, with locks recomputed the way the API will.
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
  const cards = board.cards.map((card) => (card.id === cardId ? { ...card, ...changes } : card));
  return withLocks({ ...board, cards });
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

/** How many cards on the board require `cardId`. */
export function dependentCount(board: BoardDetail, cardId: string): number {
  return board.dependencies.filter((edge) => edge.prerequisiteId === cardId).length;
}
