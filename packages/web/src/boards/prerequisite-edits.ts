import type { BoardDetail } from "@kanbranch/api-client";
import { type PlacedCard, placedCard } from "./board-lanes";
import { graphOf, judgeLink } from "./dependency-edits";
import { prerequisiteIdsOf } from "./unlock-rules";

/**
 * The prerequisites a card's form adds and removes, as card ids. Kept apart from the ones on the
 * board, so what others link meanwhile still shows and is left alone.
 */
export interface PrerequisiteChanges {
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

export const NO_PREREQUISITE_CHANGES: PrerequisiteChanges = { added: [], removed: [] };

/** A card that could become a prerequisite. */
export interface PrerequisiteOption {
  readonly placed: PlacedCard;
  /** Whether it already waits on the card, so requiring it would close a loop. */
  readonly closesLoop: boolean;
}

export function withAdded(changes: PrerequisiteChanges, cardId: string): PrerequisiteChanges {
  return {
    added: [...changes.added, cardId],
    removed: changes.removed.filter((id) => id !== cardId),
  };
}

export function withRemoved(changes: PrerequisiteChanges, cardId: string): PrerequisiteChanges {
  return {
    added: changes.added.filter((id) => id !== cardId),
    removed: [...changes.removed, cardId],
  };
}

/** Ids of the cards `cardId` requires once `changes` are made, in the order the board lists them. */
export function prerequisiteIdsWith(
  board: BoardDetail,
  cardId: string,
  changes: PrerequisiteChanges,
): string[] {
  const ids = new Set([...prerequisiteIdsOf(board, cardId), ...changes.added]);
  for (const removed of changes.removed) {
    ids.delete(removed);
  }
  return board.cards.filter((card) => ids.has(card.id)).map((card) => card.id);
}

/** The part of `changes` the board doesn't have yet. Others may have made some of them already. */
export function unsavedPrerequisites(
  board: BoardDetail,
  cardId: string,
  changes: PrerequisiteChanges,
): PrerequisiteChanges {
  const current = prerequisiteIdsOf(board, cardId);
  const wanted = prerequisiteIdsWith(board, cardId, changes);
  return {
    added: wanted.filter((id) => !current.includes(id)),
    removed: current.filter((id) => !wanted.includes(id)),
  };
}

/**
 * The cards that could join `prerequisiteIds` as prerequisites of `cardId`. Those that would
 * close a loop come last, to be shown but refused.
 *
 * @throws UnknownNodeError if `cardId` is not on the board.
 */
export function prerequisiteOptions(
  board: BoardDetail,
  cardId: string,
  prerequisiteIds: readonly string[],
): PrerequisiteOption[] {
  // The form only changes links into the card, and a loop leaves the card by its other links,
  // so the board's own graph is enough to find it.
  const graph = graphOf(board);
  const options = board.cards.flatMap(({ id }) => {
    const placed = placedCard(board, id);
    if (placed === undefined || id === cardId || prerequisiteIds.includes(id)) {
      return [];
    }
    const verdict = judgeLink(graph, { prerequisiteId: id, dependentId: cardId });
    return { placed, closesLoop: verdict.kind === "cycle" };
  });
  return [
    ...options.filter(({ closesLoop }) => !closesLoop),
    ...options.filter(({ closesLoop }) => closesLoop),
  ];
}
