import { ApiError, type BoardDetail, type Dependency, toApiCondition } from "@kanbranch/api-client";
import { DependencyGraph, referencedCards, removeCard } from "@kanbranch/core";
import { errorMessage } from "@/api/client";
import { titleOf } from "./board-lanes";
import { withLocks } from "./board-locks";

/** What adding a dependency would do to the board. */
export type LinkVerdict =
  | { readonly kind: "allowed" }
  | { readonly kind: "exists" }
  | {
      readonly kind: "cycle";
      /** In edge direction, from the new prerequisite back to it, as core reports it. */
      readonly cycle: readonly string[];
    };

/** The board's dependency graph, for checking new dependencies. */
export function graphOf(board: BoardDetail): DependencyGraph {
  return new DependencyGraph({
    nodes: board.cards.map((card) => card.id),
    dependencies: board.dependencies.map(toCoreDependency),
  });
}

/**
 * Whether `dependency` can be added to the board `graph` describes, with the same cycle check
 * the API runs.
 *
 * @throws UnknownNodeError if either card is not in the graph.
 */
export function judgeLink(graph: DependencyGraph, dependency: Dependency): LinkVerdict {
  if (graph.prerequisitesOf(dependency.dependentId).includes(dependency.prerequisiteId)) {
    return { kind: "exists" };
  }
  const cycle = graph.cycleCreatedBy(toCoreDependency(dependency));
  return cycle === undefined ? { kind: "allowed" } : { kind: "cycle", cycle };
}

/** Why `dependency` can't be added, worded for people, or undefined when it can. */
export function refusalOf(
  board: BoardDetail,
  dependency: Dependency,
  verdict: LinkVerdict,
): string | undefined {
  const title = (cardId: string) => `"${titleOf(board, cardId)}"`;
  switch (verdict.kind) {
    case "allowed":
      return undefined;
    case "exists":
      return `${title(dependency.dependentId)} already requires ${title(dependency.prerequisiteId)}.`;
    case "cycle":
      return loopText(board, verdict.cycle);
  }
}

/** Why a write that adds dependencies failed, with a loop the API found told by card titles. */
export function linkErrorMessage(board: BoardDetail, error: unknown): string {
  const cycle = error instanceof ApiError ? error.problem?.cycle : undefined;
  return cycle === undefined ? errorMessage(error) : loopText(board, cycle);
}

/**
 * The board after adding `dependency`, with locks recomputed. Unchanged if it already exists.
 *
 * @throws Error if a card sits in a column that is not on the board.
 */
export function withDependency(board: BoardDetail, dependency: Dependency): BoardDetail {
  if (board.dependencies.some(sameAs(dependency))) {
    return board;
  }
  return withLocks({ ...board, dependencies: [...board.dependencies, dependency] });
}

/**
 * The board after removing `dependency`, the way the API removes it: the prerequisite also
 * leaves the dependent's unlock rule, and locks are recomputed.
 *
 * @throws Error if a card sits in a column that is not on the board.
 */
export function withoutDependency(board: BoardDetail, dependency: Dependency): BoardDetail {
  const cards = board.cards.map((card) => {
    const rule = card.unlockCondition;
    if (
      card.id !== dependency.dependentId ||
      rule === null ||
      !referencedCards(rule).has(dependency.prerequisiteId)
    ) {
      return card;
    }
    return {
      ...card,
      unlockCondition: toApiCondition(removeCard(rule, dependency.prerequisiteId)),
    };
  });
  const dependencies = board.dependencies.filter((edge) => !sameAs(dependency)(edge));
  return withLocks({ ...board, cards, dependencies });
}

function loopText(board: BoardDetail, cycle: readonly string[]): string {
  return cycle.length <= 2
    ? "A card can't require itself."
    : `That would close a loop: ${cycle.map((id) => `"${titleOf(board, id)}"`).join(" → ")}.`;
}

function sameAs(dependency: Dependency): (edge: Dependency) => boolean {
  return (edge) =>
    edge.prerequisiteId === dependency.prerequisiteId &&
    edge.dependentId === dependency.dependentId;
}

function toCoreDependency({ prerequisiteId, dependentId }: Dependency) {
  return { prerequisite: prerequisiteId, dependent: dependentId };
}
