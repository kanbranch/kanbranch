import type { BoardDetail, Dependency } from "@kanbranch/api-client";
import { cardsIn, NO_COLUMNS, withoutColumns } from "./hidden-columns";
import { sortedCardIds } from "./lane-sorts";
import { orderOf, type TreeArrangement, treeOrderSort, viewOf } from "./tree-arrangement";
import { lanesOf, type TreeLanes } from "./tree-lane-groups";
import type { LaneBand } from "./tree-lanes";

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
  /** The places the viewer gave cards, by card id. Without any, the tree lays itself out. */
  readonly spots: Readonly<Record<string, Point>>;
  /** The lanes to put the cards in, when the tree is arranged in lanes. */
  readonly lanes?: TreeLanes;
  /**
   * The card ids in the order the cards of each column of links go in, top to bottom, when the
   * tree orders them otherwise than by links.
   */
  readonly ranked?: readonly string[];
  /** Whether the cards without links go in the first column of links, instead of in rows. */
  readonly asList?: true;
  /**
   * The places the viewer gave the cards the tree leaves out, which the cards it places itself
   * keep clear of, so none covers them when they show again.
   */
  readonly reserved?: readonly Point[];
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
  /** The lanes the cards are in, top to bottom, when the tree is arranged in lanes. */
  readonly lanes?: readonly LaneBand[];
}

/** What a link is called in the tree, and in its layout. */
export function edgeIdOf({ prerequisiteId, dependentId }: Dependency): string {
  return `${prerequisiteId}->${dependentId}`;
}

/**
 * What the layout of `board`'s tree, arranged as `arrangement` says, depends on: only the custom
 * arrangement has the viewer's places, only lanes their lanes, and only an order other than by
 * links the cards in that order. The cards of the columns `leftOut` are left out, with their
 * links, and in custom, their places are kept clear.
 */
export function treeShape(
  board: BoardDetail,
  arrangement: TreeArrangement,
  leftOut: ReadonlySet<string> = NO_COLUMNS,
): TreeShape {
  const shown = withoutColumns(board, leftOut);
  const custom = arrangement.kind === "custom";
  const spots = custom ? spotsOf(shown) : {};
  const reserved = custom ? Object.values(spotsOf({ cards: cardsIn(board, leftOut) })) : [];
  const cardIds = shown.cards.map((card) => card.id).toSorted();
  const sort = treeOrderSort(orderOf(arrangement));
  return {
    cardIds,
    dependencies: shown.dependencies
      .map(({ prerequisiteId, dependentId }) => ({ prerequisiteId, dependentId }))
      .toSorted(
        (a, b) =>
          compareIds(a.prerequisiteId, b.prerequisiteId) ||
          compareIds(a.dependentId, b.dependentId),
      ),
    spots,
    ...(arrangement.kind === "lanes" && { lanes: lanesOf(shown, arrangement.by) }),
    ...(sort !== undefined && { ranked: sortedCardIds(shown, cardIds, sort) }),
    ...(viewOf(arrangement) === "list" && { asList: true as const }),
    ...(reserved.length > 0 && { reserved }),
  };
}

/** The places the viewer gave the cards `cards`, by card id, in the order of their ids. */
function spotsOf({ cards }: Pick<BoardDetail, "cards">): Record<string, Point> {
  return Object.fromEntries(
    cards
      .flatMap(({ id, treeSpot }) => (treeSpot === null ? [] : [[id, treeSpot] as const]))
      .toSorted(([a], [b]) => compareIds(a, b)),
  );
}

function compareIds(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}
