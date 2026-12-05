import type { ColumnCategory } from "./column-category";
import { type Dependency, DependencyGraph, UnknownNodeError } from "./graph";
import {
  type AllCondition,
  isConditionMet,
  referencedCards,
  type UnlockCondition,
  type UnlockContext,
} from "./unlock-condition";

/** What lock computation needs to know about a card. Richer card objects fit too. */
export interface CardState<Id extends string = string> {
  readonly id: Id;
  readonly category: ColumnCategory;
  /** Custom rule. Without one the card needs every prerequisite done. */
  readonly unlockCondition?: UnlockCondition<Id> | undefined;
}

export interface BoardState<Id extends string = string> {
  readonly cards: readonly CardState<Id>[];
  readonly dependencies: Iterable<Dependency<Id>>;
}

/** The rule for a card without a custom one: every prerequisite done. */
export function defaultUnlockCondition<Id extends string>(
  prerequisites: readonly Id[],
): AllCondition<Id> {
  return {
    type: "all",
    conditions: prerequisites.map((card) => ({ type: "cardDone", card })),
  };
}

/**
 * Cards on a board whose unlock rule is not met.
 *
 * Each card is judged on its own from the categories of the cards its rule mentions, so a
 * lock never cascades. A done card whose rule changed afterwards is reported locked, but its
 * dependents still see it as done.
 *
 * @throws UnknownNodeError if a dependency or rule references a card not on the board.
 * @throws DuplicateNodeError if two cards share an id.
 * @throws DuplicateDependencyError if a dependency is listed twice.
 */
export function findLockedCards<Id extends string>(board: BoardState<Id>): Set<Id> {
  const graph = new DependencyGraph({
    nodes: board.cards.map((card) => card.id),
    dependencies: board.dependencies,
  });
  const categories = new Map(board.cards.map((card) => [card.id, card.category]));
  const context: UnlockContext<Id> = {
    categoryOf(card) {
      const category = categories.get(card);
      if (category === undefined) {
        throw new UnknownNodeError(card);
      }
      return category;
    },
  };

  const locked = new Set<Id>();
  for (const card of board.cards) {
    const condition =
      card.unlockCondition ?? defaultUnlockCondition(graph.prerequisitesOf(card.id));
    if (!isConditionMet(condition, context)) {
      locked.add(card.id);
    }
  }
  return locked;
}

/**
 * Cards `condition` references that are not prerequisites of `card`. Empty means valid.
 *
 * A rule may only use its card's own prerequisites, so the tree view always shows what a rule
 * depends on. Prerequisites the rule leaves out are allowed; they just don't gate the card.
 *
 * @throws UnknownNodeError if `card` is not in the graph.
 */
export function invalidReferences<Id extends string>(
  card: Id,
  condition: UnlockCondition<Id>,
  graph: DependencyGraph<Id>,
): Id[] {
  const prerequisites = new Set(graph.prerequisitesOf(card));
  return [...referencedCards(condition)].filter((referenced) => !prerequisites.has(referenced));
}
