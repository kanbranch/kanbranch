import {
  type CardScale,
  type Dependency,
  DependencyGraph,
  referencedCards,
  removeCard,
  type UnlockCondition,
} from "@kanbranch/core";
import type { DeletedCardContents } from "@kanbranch/db";
import { canonicalJson } from "./card-revision";
import { positionAgain } from "./positions";
import type { BoardContents } from "./store/boards";

/** How a deleted card goes back on its board, as the board is now. */
export interface CardRestoration {
  readonly column: { readonly id: string; readonly name: string };
  /**
   * Its place in the order of its column of the person restoring it, or null for none, so they
   * see it first, as everyone else does.
   */
  readonly position: string | null;
  readonly unlockCondition: UnlockCondition | null;
  readonly priorityId: string | null;
  readonly complexityId: string | null;
  readonly tagIds: readonly string[];
  /** Its links to add back, to its prerequisites and from the cards that required it. */
  readonly dependencies: readonly Dependency[];
  /** The rules to give back to the cards that required it, which waited on it in them. */
  readonly rules: readonly { cardId: string; unlockCondition: UnlockCondition | null }[];
}

/** What a card had when it was deleted that a restoration doesn't give back. */
export interface RestorationLoss {
  /** Whether its column is gone, so it goes to another. */
  readonly column: boolean;
  readonly priority: boolean;
  readonly complexity: boolean;
  /** How many of its tags are gone. */
  readonly tags: number;
  /** The cards it required and no longer does: deleted since, or closing a cycle now. */
  readonly prerequisiteIds: string[];
  /** The cards that required it and no longer do, for the same reasons. */
  readonly dependentIds: string[];
}

/** What a board has now that a restored card may take back. */
export interface RestoringBoard {
  /** As the person restoring the card sees it. */
  readonly contents: BoardContents;
  /** The levels of each scale the board uses. */
  readonly levelIds: Readonly<Record<CardScale, ReadonlySet<string>>>;
  /** Its workspace's tags. */
  readonly tagIds: ReadonlySet<string>;
}

/**
 * How the deleted card `cardId` goes back on its board as the board is now: in its column, or in
 * the first not-started column when its column is gone. In its column, the person restoring it
 * gets back the place `deleted` gave it there, or one right after when they gave that place to
 * another card since. It keeps the levels and tags that still exist, and the links to cards
 * still on the board but those that would now close a cycle, and its rule forgets the
 * prerequisites it doesn't get back. The cards that required it get the rules they had before
 * the delete took it out of them, unless they changed since.
 *
 * @returns Undefined when the board has no column to put it in.
 */
export function cardRestoration(
  cardId: string,
  deleted: DeletedCardContents,
  { contents, levelIds, tagIds }: RestoringBoard,
): CardRestoration | undefined {
  const column =
    contents.columns.find(({ id }) => id === deleted.columnId) ??
    contents.columns.find(({ category }) => category === "not_started") ??
    contents.columns[0];
  if (column === undefined) {
    return undefined;
  }
  const placed = contents.cards.flatMap(({ id, columnId, position }) =>
    columnId === column.id && position !== null ? [{ id, position }] : [],
  );
  const position =
    column.id === deleted.columnId && deleted.position !== null
      ? positionAgain(placed, deleted.position)
      : null;

  const onBoard = new Map(contents.cards.map((card) => [card.id, card]));
  const links = [
    ...deleted.prerequisiteIds.map((prerequisite) => ({ prerequisite, dependent: cardId })),
    ...deleted.dependents.map(({ cardId: dependent }) => ({ prerequisite: cardId, dependent })),
  ];
  const dependencies: Dependency[] = [];
  for (const link of links) {
    const graph = new DependencyGraph({
      nodes: [...onBoard.keys(), cardId],
      dependencies: [...contents.dependencies, ...dependencies],
    });
    if (
      graph.has(link.prerequisite) &&
      graph.has(link.dependent) &&
      graph.cycleCreatedBy(link) === undefined
    ) {
      dependencies.push(link);
    }
  }
  const graph = new DependencyGraph({
    nodes: [...onBoard.keys(), cardId],
    dependencies: [...contents.dependencies, ...dependencies],
  });

  const rules = deleted.dependents.flatMap(({ cardId: dependentId, ruleBefore, ruleAfter }) => {
    const dependent = onBoard.get(dependentId);
    const relinked = dependencies.some(({ dependent: id }) => id === dependentId);
    const unchanged =
      dependent !== undefined &&
      canonicalJson(dependent.unlockCondition) === canonicalJson(ruleAfter);
    if (!relinked || !unchanged || canonicalJson(ruleBefore) === canonicalJson(ruleAfter)) {
      return [];
    }
    return [
      {
        cardId: dependentId,
        unlockCondition: withPrerequisitesOnly(ruleBefore, dependentId, graph),
      },
    ];
  });

  const level = (kind: CardScale, id: string | null) =>
    id !== null && levelIds[kind].has(id) ? id : null;
  return {
    column,
    position,
    unlockCondition: withPrerequisitesOnly(deleted.unlockCondition, cardId, graph),
    priorityId: level("priority", deleted.priorityId),
    complexityId: level("complexity", deleted.complexityId),
    tagIds: deleted.tagIds.filter((id) => tagIds.has(id)),
    dependencies,
    rules,
  };
}

/** What `deleted` held that `restoration` of the card `cardId` leaves out. */
export function restorationLoss(
  cardId: string,
  deleted: DeletedCardContents,
  restoration: CardRestoration,
): RestorationLoss {
  const prerequisites = new Set(
    restoration.dependencies
      .filter(({ dependent }) => dependent === cardId)
      .map(({ prerequisite }) => prerequisite),
  );
  const dependents = new Set(
    restoration.dependencies
      .filter(({ prerequisite }) => prerequisite === cardId)
      .map(({ dependent }) => dependent),
  );
  return {
    column: restoration.column.id !== deleted.columnId,
    priority: restoration.priorityId !== deleted.priorityId,
    complexity: restoration.complexityId !== deleted.complexityId,
    tags: deleted.tagIds.length - restoration.tagIds.length,
    prerequisiteIds: deleted.prerequisiteIds.filter((id) => !prerequisites.has(id)),
    dependentIds: deleted.dependents
      .map(({ cardId: id }) => id)
      .filter((id) => !dependents.has(id)),
  };
}

/** `rule` without the cards it names that are not prerequisites of `cardId` in `graph`. */
function withPrerequisitesOnly(
  rule: UnlockCondition | null,
  cardId: string,
  graph: DependencyGraph,
): UnlockCondition | null {
  if (rule === null) {
    return null;
  }
  const prerequisites = new Set(graph.prerequisitesOf(cardId));
  return [...referencedCards(rule)]
    .filter((referenced) => !prerequisites.has(referenced))
    .reduce<UnlockCondition>((kept, outsider) => removeCard(kept, outsider), rule);
}
