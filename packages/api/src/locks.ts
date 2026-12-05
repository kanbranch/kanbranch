import { DependencyGraph, findLockedCards, referencedCards, removeCard } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import type { BoardContents } from "./store/boards";
import { findCard, updateCard } from "./store/cards";

/** The board's dependency graph, for cycle and rule-reference checks. */
export function graphOf(contents: BoardContents): DependencyGraph {
  return new DependencyGraph({
    nodes: contents.cards.map((card) => card.id),
    dependencies: contents.dependencies,
  });
}

/** Ids of the board's locked cards, computed by core from its columns, rules and graph. */
export function lockedCardsOf(contents: BoardContents): Set<string> {
  const categoryOfColumn = new Map(contents.columns.map((column) => [column.id, column.category]));
  return findLockedCards({
    cards: contents.cards.map((card) => {
      const category = categoryOfColumn.get(card.columnId);
      if (category === undefined) {
        throw new Error(`Card ${card.id} sits in column ${card.columnId}, which is not loaded.`);
      }
      return { id: card.id, category, unlockCondition: card.unlockCondition ?? undefined };
    }),
    dependencies: contents.dependencies,
  });
}

/**
 * Takes `removedCardId` out of the unlock rules of `dependentIds`, for when that card or its
 * dependency is being deleted. Run it in the same transaction as the delete.
 */
export async function stripCardFromRules(
  db: Database,
  removedCardId: string,
  dependentIds: readonly string[],
): Promise<void> {
  for (const dependentId of dependentIds) {
    const dependent = await findCard(db, dependentId);
    const rule = dependent?.unlockCondition ?? undefined;
    if (rule !== undefined && referencedCards(rule).has(removedCardId)) {
      await updateCard(db, dependentId, { unlockCondition: removeCard(rule, removedCardId) });
    }
  }
}
