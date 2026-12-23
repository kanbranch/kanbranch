import type { BoardDetail, Dependency } from "@kanbranch/api-client";

/** Size of every card in the tree. Fixed, so ELK can lay the tree out before anything renders. */
export const CARD_NODE_SIZE = { width: 240, height: 76 } as const;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** What a board's tree layout depends on, and nothing else, so other changes keep the layout. */
export interface TreeShape {
  /** Sorted by id, which follows creation order, so moving cards around keeps the layout. */
  readonly cardIds: readonly string[];
  /** Sorted by prerequisite, then dependent. */
  readonly dependencies: readonly Dependency[];
  /** The places people gave cards, by card id. Without any, the tree lays itself out. */
  readonly spots: Readonly<Record<string, Point>>;
}

/** Where the cards of a tree go, and the links between them. */
export interface TreeLayout {
  /** Top-left corner of each card, by card id. */
  readonly cards: Readonly<Record<string, Point>>;
  /**
   * The path of each link, by `edgeIdOf`: from the prerequisite's right side to the dependent's
   * left, in horizontal and vertical segments that go around cards.
   */
  readonly routes: Readonly<Record<string, readonly Point[]>>;
}

/** What a link is called in the tree, and in its layout. */
export function edgeIdOf({ prerequisiteId, dependentId }: Dependency): string {
  return `${prerequisiteId}->${dependentId}`;
}

export function treeShape(board: BoardDetail): TreeShape {
  return {
    cardIds: board.cards.map((card) => card.id).toSorted(),
    dependencies: board.dependencies
      .map(({ prerequisiteId, dependentId }) => ({ prerequisiteId, dependentId }))
      .toSorted(
        (a, b) =>
          compareIds(a.prerequisiteId, b.prerequisiteId) ||
          compareIds(a.dependentId, b.dependentId),
      ),
    spots: Object.fromEntries(
      board.cards.flatMap(({ id, treeSpot }) => (treeSpot === null ? [] : [[id, treeSpot]])),
    ),
  };
}

function compareIds(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}
