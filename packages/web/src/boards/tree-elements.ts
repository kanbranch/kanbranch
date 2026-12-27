import type { BoardDetail, Card, Column, Dependency, Tag } from "@kanbranch/api-client";
import { type DependencyGraph, referencedCards } from "@kanbranch/core";
import type { Edge, HandleType, Node } from "@xyflow/react";
import { tagsOf } from "@/tags/tags";
import { type Blockers, blockersOf, titleOf } from "./board-lanes";
import { isPendingCard } from "./card-edits";
import { type CardLevel, cardLevels } from "./card-levels";
import { judgeLink, refusalOf } from "./dependency-edits";
import { CARD_NODE_SIZE, edgeIdOf, type Point, type TreeLayout } from "./tree-shape";

// React Flow wants node and edge data as object types, not interfaces.

export type CardNodeData = {
  readonly card: Card;
  readonly column: Column;
  /** What keeps a locked card locked. Undefined when unlocked. */
  readonly blockers: Blockers | undefined;
  /** The levels it is rated with, priority first. */
  readonly levels: readonly CardLevel[];
  /** Its tags, by name. */
  readonly tags: readonly Tag[];
};
export type CardNode = Node<CardNodeData, "card">;

export type DependencyEdgeData = {
  /** Whether the dependent's rule counts this prerequisite. The default rule counts them all. */
  readonly gating: boolean;
  /** Whether the prerequisite is done. */
  readonly met: boolean;
  /** Its path around the cards, unless the layout predates it. */
  readonly route?: readonly Point[];
};
export type DependencyEdge = Edge<DependencyEdgeData, "dependency">;

/**
 * The board's cards as React Flow nodes, placed by `layout`. Cards the layout has not placed
 * yet, such as one created since, are left out until it does.
 *
 * @throws Error if a card sits in a column that is not on the board.
 */
export function treeNodes(board: BoardDetail, layout: TreeLayout): CardNode[] {
  const columnsById = new Map(board.columns.map((column) => [column.id, column]));
  return board.cards.flatMap((card) => {
    const position = layout.cards[card.id];
    if (position === undefined) {
      return [];
    }
    const column = columnsById.get(card.columnId);
    if (column === undefined) {
      throw new Error(
        `Card ${card.id} sits in column ${card.columnId}, which is not on the board.`,
      );
    }
    return [
      {
        id: card.id,
        type: "card",
        position,
        ...CARD_NODE_SIZE,
        data: {
          card,
          column,
          blockers: blockersOf(board, card),
          levels: cardLevels(board, card),
          tags: tagsOf(board, card),
        },
        // The API has to know a card before it can keep its place.
        ...(isPendingCard(card.id) ? { draggable: false } : {}),
        deletable: false,
      },
    ];
  });
}

/** The nodes' ids in the order people read the tree: from the left, each layer from the top. */
export function readingOrder(nodes: readonly CardNode[]): string[] {
  return nodes
    .toSorted(
      (first, second) =>
        first.position.x - second.position.x || first.position.y - second.position.y,
    )
    .map(({ id }) => id);
}

/**
 * The board's dependencies as React Flow edges from prerequisite to dependent, along the routes
 * `layout` gives them, skipping those whose cards it has not placed.
 *
 * @throws Error if a dependency or a card's column is not on the board.
 */
export function treeEdges(
  board: BoardDetail,
  layout: TreeLayout,
  selectedIds: ReadonlySet<string>,
): DependencyEdge[] {
  const cardsById = new Map(board.cards.map((card) => [card.id, card]));
  const doneColumnIds = new Set(
    board.columns.filter((column) => column.category === "done").map((column) => column.id),
  );

  function cardById(cardId: string): Card {
    const card = cardsById.get(cardId);
    if (card === undefined) {
      throw new Error(`Card ${cardId} is not on board ${board.id}.`);
    }
    return card;
  }

  return board.dependencies.flatMap((dependency) => {
    const { prerequisiteId, dependentId } = dependency;
    if (layout.cards[prerequisiteId] === undefined || layout.cards[dependentId] === undefined) {
      return [];
    }
    const rule = cardById(dependentId).unlockCondition;
    const id = edgeIdOf(dependency);
    const route = layout.routes[id];
    return [
      {
        id,
        type: "dependency",
        source: prerequisiteId,
        target: dependentId,
        selected: selectedIds.has(id),
        data: {
          gating: rule === null || referencedCards(rule).has(prerequisiteId),
          met: doneColumnIds.has(cardById(prerequisiteId).columnId),
          ...(route === undefined ? {} : { route }),
        },
      },
    ];
  });
}

/** The nodes with the `moved` ones where they are being dragged, the others as they were. */
export function withNodesMoved(
  nodes: readonly CardNode[],
  moved: Readonly<Record<string, Point>>,
): CardNode[] {
  return nodes.map((node) => {
    const position = moved[node.id];
    return position === undefined ? node : { ...node, position };
  });
}

/** The nodes with the cards `held` in place, which can't be dragged nor moved with the keys. */
export function withNodesHeld(nodes: readonly CardNode[], held: ReadonlySet<string>): CardNode[] {
  return nodes.map((node) => (held.has(node.id) ? { ...node, draggable: false } : node));
}

/** The nodes as far in front of the others as `levels` says, by card id. */
export function withNodesStacked(
  nodes: readonly CardNode[],
  levels: Readonly<Record<string, number>>,
): CardNode[] {
  return nodes.map((node) => {
    const zIndex = levels[node.id];
    return zIndex === undefined ? node : { ...node, zIndex };
  });
}

/**
 * The edges without the routes of those of the `moved` cards, which no longer lead to them:
 * they are drawn straight to their cards until the cards settle.
 */
export function withRoutesDropped(
  edges: readonly DependencyEdge[],
  moved: Readonly<Record<string, Point>>,
): DependencyEdge[] {
  return edges.map((edge) => {
    if (edge.data === undefined || !(edge.source in moved || edge.target in moved)) {
      return edge;
    }
    const { route: _route, ...data } = edge.data;
    return { ...edge, data };
  });
}

/** The dependency an edge, or a connection React Flow proposes, stands for. */
export function dependencyOf({ source, target }: { source: string; target: string }): Dependency {
  return { prerequisiteId: source, dependentId: target };
}

/**
 * The dependency a connection drag would add, from the card it started at and the card it
 * hovers. Dragging from a card's source handle makes the hovered card require it; dragging
 * from its target handle makes it require the hovered card.
 */
export function dependencyOfDrag(
  fromCardId: string,
  fromHandle: HandleType,
  toCardId: string,
): Dependency {
  return fromHandle === "source"
    ? { prerequisiteId: fromCardId, dependentId: toCardId }
    : { prerequisiteId: toCardId, dependentId: fromCardId };
}

/** The ids selected after React Flow's selection changes. */
export function withSelections(
  selectedIds: ReadonlySet<string>,
  changes: Iterable<{ readonly id: string; readonly selected: boolean }>,
): ReadonlySet<string> {
  const next = new Set(selectedIds);
  for (const change of changes) {
    if (change.selected) {
      next.add(change.id);
    } else {
      next.delete(change.id);
    }
  }
  return next;
}

/** One end of a connection drag: a card and the side of it the handle is on. */
export interface DragEnd {
  readonly cardId: string;
  readonly handle: HandleType;
}

export interface DragHint {
  readonly text: string;
  /** Whether dropping here would be refused. */
  readonly refused: boolean;
}

/**
 * What to tell someone dragging a connection from `from`, while it hovers `to` (undefined when
 * it hovers no handle). Says which dependency the drop would add, or why it would be refused.
 */
export function dragHint(
  board: BoardDetail,
  graph: DependencyGraph,
  from: DragEnd,
  to: DragEnd | undefined,
): DragHint {
  const fromTitle = titleOf(board, from.cardId);
  if (to === undefined || to.handle === from.handle) {
    return {
      text:
        from.handle === "source"
          ? `Drop on the card that should require "${fromTitle}".`
          : `Drop on the card "${fromTitle}" should require.`,
      refused: false,
    };
  }
  const dependency = dependencyOfDrag(from.cardId, from.handle, to.cardId);
  const refusal = refusalOf(board, dependency, judgeLink(graph, dependency));
  if (refusal !== undefined) {
    return { text: refusal, refused: true };
  }
  const dependent = titleOf(board, dependency.dependentId);
  const prerequisite = titleOf(board, dependency.prerequisiteId);
  return { text: `"${dependent}" will require "${prerequisite}".`, refused: false };
}
