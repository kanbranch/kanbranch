import type {
  BoardDetail,
  Card,
  CardScale,
  Column,
  Dependency,
  Level,
  Scale,
} from "@kanbranch/api-client";
import type { LevelPlacement } from "@/levels/level-moves";
import { cardOrder } from "./board-lanes";
import { withLocks } from "./board-locks";
import type { BoardChanges } from "./board-settings";
import {
  type CardChanges,
  type CardEdit,
  cardLabel,
  columnForNewCard,
  withCardEdited,
  withoutCard,
} from "./card-edits";
import {
  applyPlacement,
  type CardPlacement,
  type ColumnArrangement,
  placementIn,
  withArrangement,
} from "./card-moves";
import {
  type ColumnChanges,
  type ColumnPlacement,
  withColumnAdded,
  withColumnChanged,
  withColumnMoved,
  withoutColumn,
} from "./column-edits";
import { withDependency, withoutDependency } from "./dependency-edits";
import { type LaneSort, type LaneSorts, laneSortOf } from "./lane-sorts";
import { type OwnTree, sameGroups } from "./own-tree";
import { hasValues, type LevelChanges, nextOf } from "./setup-undo";
import {
  orderOf,
  sameArrangement,
  type TreeArrangement,
  treeOrderText,
  viewOf,
} from "./tree-arrangement";
import { type TreeSpots, withTreeSpots } from "./tree-spots";
import { prerequisiteIdsOf } from "./unlock-rules";

/** Which way a step is replayed. */
export type UndoDirection = "undo" | "redo";

/** Where a card sits: its column, and the card right after it, if any. */
export interface CardSpot {
  readonly columnId: string;
  readonly beforeId: string | undefined;
}

/**
 * A change a step made, from one state of the board to another, which undo replays backward
 * and redo forward.
 */
export type BoardTransition =
  | {
      readonly kind: "cardFields";
      readonly cardId: string;
      /** The fields the change touched, as they were and as it left them. */
      readonly before: CardChanges;
      readonly after: CardChanges;
    }
  | {
      readonly kind: "cardPlace";
      readonly cardId: string;
      readonly before: CardSpot;
      readonly after: CardSpot;
    }
  | {
      readonly kind: "cardPresence";
      /** The card as it was while on the board. */
      readonly card: Card;
      /** Its links then, to show them back at once when it is restored. */
      readonly links: readonly Dependency[];
      readonly before: boolean;
      readonly after: boolean;
    }
  | {
      readonly kind: "columnOrder";
      readonly columnId: string;
      readonly before: readonly string[];
      readonly after: readonly string[];
    }
  | {
      /** How the viewer sorts a column, which this browser keeps. */
      readonly kind: "laneSort";
      readonly columnId: string;
      readonly before: LaneSort;
      readonly after: LaneSort;
    }
  | {
      /** How the viewer arranges the tree, which their account keeps. */
      readonly kind: "treeArrangement";
      readonly before: TreeArrangement;
      readonly after: TreeArrangement;
    }
  | {
      /** The groups of the viewer's own arrangement of the tree, which their account keeps. */
      readonly kind: "ownTree";
      readonly before: OwnTree;
      readonly after: OwnTree;
    }
  | {
      /** Where cards are in the tree view, or null where the tree places them itself. */
      readonly kind: "treeSpots";
      readonly before: TreeSpots;
      readonly after: TreeSpots;
    }
  | {
      readonly kind: "columnFields";
      readonly columnId: string;
      readonly before: ColumnChanges;
      readonly after: ColumnChanges;
    }
  | {
      readonly kind: "columnPlace";
      readonly columnId: string;
      /** The column right after it, or undefined when it is last. */
      readonly before: string | undefined;
      readonly after: string | undefined;
    }
  | {
      readonly kind: "columnPresence";
      /** The column as it was while on the board. */
      readonly column: Column;
      readonly before: boolean;
      readonly after: boolean;
    }
  | {
      readonly kind: "boardFields";
      readonly before: BoardChanges;
      readonly after: BoardChanges;
    }
  | {
      /** Whether the board has a scale of its own instead of its workspace's. */
      readonly kind: "ownScale";
      /** The board's own as it was while it had it. */
      readonly scale: Scale;
      readonly before: boolean;
      readonly after: boolean;
    }
  // Levels are those of the board's own scales, as only those are the board's to change.
  | {
      readonly kind: "levelFields";
      readonly scale: CardScale;
      readonly levelId: string;
      readonly before: LevelChanges;
      readonly after: LevelChanges;
    }
  | {
      readonly kind: "levelPlace";
      readonly scale: CardScale;
      readonly levelId: string;
      /** The level right after it, or undefined when it is last. */
      readonly before: string | undefined;
      readonly after: string | undefined;
    }
  | {
      readonly kind: "levelPresence";
      readonly scale: CardScale;
      /** The level as it was while on its scale. */
      readonly level: Level;
      /**
       * The level its cards went to when it was deleted, or null for none. Left out for a level
       * that was added, which only goes again while no card is rated with it.
       */
      readonly cardsMovedTo?: string | null;
      readonly before: boolean;
      readonly after: boolean;
    };

/** One thing someone did on a board, which one undo takes back. */
export interface UndoStep {
  /** What it did, to follow "Undid" and "Redid": "moving #12 Build it to Done". */
  readonly action: string;
  readonly transitions: readonly BoardTransition[];
}

/** A write to the API that replays a transition. */
export type BoardRequest =
  | { readonly kind: "editCard"; readonly edit: CardEdit }
  | { readonly kind: "moveCard"; readonly placement: CardPlacement }
  | { readonly kind: "deleteCard"; readonly cardId: string }
  | { readonly kind: "restoreCard"; readonly card: Card; readonly links: readonly Dependency[] }
  | { readonly kind: "arrangeCards"; readonly arrangement: ColumnArrangement }
  | { readonly kind: "placeCards"; readonly spots: TreeSpots }
  | { readonly kind: "editColumn"; readonly columnId: string; readonly changes: ColumnChanges }
  | { readonly kind: "moveColumn"; readonly placement: ColumnPlacement }
  | { readonly kind: "deleteColumn"; readonly columnId: string }
  | { readonly kind: "restoreColumn"; readonly column: Column }
  | { readonly kind: "editBoard"; readonly changes: BoardChanges }
  | { readonly kind: "shareScale"; readonly scale: CardScale }
  | { readonly kind: "restoreScale"; readonly scaleId: string }
  | { readonly kind: "editLevel"; readonly levelId: string; readonly changes: LevelChanges }
  | { readonly kind: "moveLevel"; readonly placement: LevelPlacement }
  | {
      readonly kind: "deleteLevel";
      readonly levelId: string;
      readonly moveCardsTo: string | null;
    }
  | { readonly kind: "restoreLevel"; readonly levelId: string };

/** The step that takes back adding `card`. */
export function addingStep(card: Card): UndoStep {
  return {
    action: `adding ${cardLabel(card)}`,
    transitions: [{ kind: "cardPresence", card, links: [], before: false, after: true }],
  };
}

/** The step that takes back restoring `card`, deleted before, from the board's history. */
export function restoringStep(card: Card): UndoStep {
  return { ...addingStep(card), action: `restoring ${cardLabel(card)}` };
}

/**
 * The step that takes back `edit`, made on `board`, which the API saved as `saved`. Changing
 * prerequisites may change the rule, so the rule comes back with them.
 */
export function editingStep(board: BoardDetail, edit: CardEdit, saved: Card): UndoStep | undefined {
  const keys = Object.keys(edit.changes) as (keyof CardChanges)[];
  if (keys.includes("prerequisiteIds") && !keys.includes("unlockCondition")) {
    keys.push("unlockCondition");
  }
  const edited = withCardEdited(board, edit);
  const after = {
    ...edited,
    cards: edited.cards.map((card) => (card.id === saved.id ? saved : card)),
  };
  const before = fieldsOf(board, edit.cardId, keys);
  if (before === undefined || keys.length === 0) {
    return undefined;
  }
  return {
    action: `editing ${cardLabel(saved)}`,
    transitions: [
      {
        kind: "cardFields",
        cardId: edit.cardId,
        before,
        after: fieldsOf(after, edit.cardId, keys) ?? {},
      },
    ],
  };
}

/** The step that takes back deleting `cardId` from `board`. */
export function deletingStep(board: BoardDetail, cardId: string): UndoStep | undefined {
  const card = board.cards.find(({ id }) => id === cardId);
  if (card === undefined) {
    return undefined;
  }
  const links = board.dependencies.filter(
    (link) => link.prerequisiteId === cardId || link.dependentId === cardId,
  );
  return {
    action: `deleting ${cardLabel(card)}`,
    transitions: [{ kind: "cardPresence", card, links, before: true, after: false }],
  };
}

/** The step that takes back moving a card of `board` to `placement`. */
export function movingStep(board: BoardDetail, placement: CardPlacement): UndoStep | undefined {
  const card = board.cards.find(({ id }) => id === placement.cardId);
  if (card === undefined) {
    return undefined;
  }
  const before = placementIn(cardOrder(board), card.id);
  const column = board.columns.find(({ id }) => id === placement.columnId);
  const into = column === undefined || column.id === card.columnId ? "" : ` to ${column.name}`;
  return {
    action: `moving ${cardLabel(card)}${into}`,
    transitions: [
      {
        kind: "cardPlace",
        cardId: card.id,
        before: { columnId: before.columnId, beforeId: before.beforeId },
        after: { columnId: placement.columnId, beforeId: placement.beforeId },
      },
    ],
  };
}

/** The step that takes back deleting the cards `cardIds` from `board`, one after the other. */
export function deletingCardsStep(
  board: BoardDetail,
  cardIds: readonly string[],
): UndoStep | undefined {
  return stepsTogether(board, cardIds, deletingStep, withoutCard, "deleting");
}

/** The step that takes back moving cards of `board` to `placements`, one after the other. */
export function movingCardsStep(
  board: BoardDetail,
  placements: readonly CardPlacement[],
): UndoStep | undefined {
  return stepsTogether(board, placements, movingStep, applyPlacement, "moving");
}

/** One step for `changes`, made one after the other, each to the board the ones before leave. */
function stepsTogether<Change>(
  board: BoardDetail,
  changes: readonly Change[],
  stepOf: (board: BoardDetail, change: Change) => UndoStep | undefined,
  after: (board: BoardDetail, change: Change) => BoardDetail,
  doing: string,
): UndoStep | undefined {
  const steps: UndoStep[] = [];
  let current = board;
  for (const change of changes) {
    const step = stepOf(current, change);
    if (step !== undefined) {
      steps.push(step);
      current = after(current, change);
    }
  }
  const [first] = steps;
  return first === undefined || steps.length === 1
    ? first
    : {
        action: `${doing} ${steps.length} cards`,
        transitions: steps.flatMap(({ transitions }) => transitions),
      };
}

/** The step that takes back putting a column of `board` in a new custom order. */
export function arrangingStep(board: BoardDetail, arrangement: ColumnArrangement): UndoStep {
  return {
    action: `reordering ${columnName(board, arrangement.columnId)}`,
    transitions: [
      {
        kind: "columnOrder",
        columnId: arrangement.columnId,
        before: cardOrder(board)[arrangement.columnId] ?? [],
        after: arrangement.cardIds,
      },
    ],
  };
}

/** The change of cards' places in the tree of `board` to `spots`. */
export function placingTransition(board: BoardDetail, spots: TreeSpots): BoardTransition {
  return {
    kind: "treeSpots",
    before: Object.fromEntries(
      board.cards.flatMap(({ id, treeSpot }) => (id in spots ? [[id, treeSpot]] : [])),
    ),
    after: spots,
  };
}

/** The step that takes back `action`, which put cards of `board` at `spots` in its tree. */
export function placingStep(board: BoardDetail, action: string, spots: TreeSpots): UndoStep {
  return { action, transitions: [placingTransition(board, spots)] };
}

/** The change of how the viewer arranges the tree, from `before` to `after`. */
export function arrangingTreeTransition(
  before: TreeArrangement,
  after: TreeArrangement,
): BoardTransition {
  return { kind: "treeArrangement", before, after };
}

/** The change of the viewer's own arrangement of the tree, besides its cards' places. */
export function ownTreeTransition(before: OwnTree, after: OwnTree): BoardTransition {
  return { kind: "ownTree", before, after };
}

/**
 * The viewer's own arrangement, `now`, once `transition` is replayed. It stays the saved
 * arrangement it is now, unless the change was from one to another.
 */
export function ownTreeAfter(
  now: OwnTree,
  { before, after }: { readonly before: OwnTree; readonly after: OwnTree },
  direction: UndoDirection,
): OwnTree {
  const target = targetOf({ before, after }, direction);
  return before.savedId === after.savedId ? { ...target, savedId: now.savedId } : target;
}

/** The step that takes back arranging the tree another way. */
export function arrangingTreeStep(before: TreeArrangement, after: TreeArrangement): UndoStep {
  return {
    action: `showing the tree ${arrangementPhrase(after)}`,
    transitions: [arrangingTreeTransition(before, after)],
  };
}

/**
 * How the tree shows, to follow "showing the tree": "in lanes by column", or "by links, ordered
 * by creation date, descending".
 */
function arrangementPhrase(arrangement: TreeArrangement): string {
  const order = orderOf(arrangement);
  const ordered =
    (order.key === "links" ? "" : `, ordered by ${treeOrderText(order).toLowerCase()}`) +
    (viewOf(arrangement) === "list" ? ", as a list" : "");
  switch (arrangement.kind) {
    case "custom":
      return "as you arranged it";
    case "links":
      return `by links${ordered}`;
    case "lanes":
      return `in lanes by ${arrangement.by}${ordered}`;
  }
}

/** The change of how the viewer sorts a column, from `before` to `after`. */
export function sortingTransition(
  columnId: string,
  before: LaneSort,
  after: LaneSort,
): BoardTransition {
  return { kind: "laneSort", columnId, before, after };
}

/** The step that takes back sorting a column of `board` another way. */
export function sortingStep(
  board: BoardDetail,
  columnId: string,
  before: LaneSort,
  after: LaneSort,
): UndoStep {
  return {
    action: `sorting ${columnName(board, columnId)}`,
    transitions: [sortingTransition(columnId, before, after)],
  };
}

/** The step that takes back making a card of `board` require another, or stop requiring it. */
export function linkingStep(
  board: BoardDetail,
  link: Dependency,
  linked: boolean,
): UndoStep | undefined {
  const dependent = board.cards.find(({ id }) => id === link.dependentId);
  const prerequisite = board.cards.find(({ id }) => id === link.prerequisiteId);
  const keys: (keyof CardChanges)[] = ["prerequisiteIds", "unlockCondition"];
  const before = fieldsOf(board, link.dependentId, keys);
  const changed = linked ? withDependency(board, link) : withoutDependency(board, link);
  const after = fieldsOf(changed, link.dependentId, keys);
  if (dependent === undefined || prerequisite === undefined || !before || !after) {
    return undefined;
  }
  const requiring = linked ? "require" : "no longer require";
  return {
    action: `making ${cardLabel(dependent)} ${requiring} ${cardLabel(prerequisite)}`,
    transitions: [{ kind: "cardFields", cardId: link.dependentId, before, after }],
  };
}

/** How the viewer chose to see a board, which steps change too. */
export interface ViewerChoices {
  /** How they sort its columns, which this browser keeps. */
  readonly laneSorts: LaneSorts;
  /** How they arrange its tree, which their account keeps. */
  readonly treeArrangement: TreeArrangement;
  /** Their own arrangement of it, besides its cards' places, which their account keeps. */
  readonly ownTree: OwnTree;
}

/**
 * Whether `board`, and the viewer's `choices`, are still as `transition` left them: as after it,
 * to undo it, or as before it, to redo it. When someone changed them since, replaying it would
 * overwrite their change.
 */
export function isUnchangedFor(
  board: BoardDetail,
  transition: BoardTransition,
  direction: UndoDirection,
  choices: ViewerChoices,
): boolean {
  switch (transition.kind) {
    case "cardFields": {
      const card = board.cards.find(({ id }) => id === transition.cardId);
      const now = fieldsOf(board, transition.cardId, keysOf(transition.after));
      return (
        card !== undefined && now !== undefined && sameFields(now, startOf(transition, direction))
      );
    }
    case "cardPlace": {
      const card = board.cards.find(({ id }) => id === transition.cardId);
      const target = targetOf(transition, direction);
      return (
        card?.columnId === startOf(transition, direction).columnId &&
        board.columns.some(({ id }) => id === target.columnId)
      );
    }
    case "cardPresence":
      return (
        board.cards.some(({ id }) => id === transition.card.id) === startOf(transition, direction)
      );
    case "columnOrder": {
      const current = cardOrder(board)[transition.columnId];
      if (current === undefined) {
        return false;
      }
      const start = startOf(transition, direction);
      return sameList(
        current.filter((id) => start.includes(id)),
        start.filter((id) => current.includes(id)),
      );
    }
    case "laneSort":
      return sameSort(
        laneSortOf(choices.laneSorts, transition.columnId),
        startOf(transition, direction),
      );
    case "treeArrangement":
      return sameArrangement(choices.treeArrangement, startOf(transition, direction));
    case "ownTree":
      return sameGroups(choices.ownTree.groups, startOf(transition, direction).groups);
    case "treeSpots": {
      const start = startOf(transition, direction);
      return board.cards.every(({ id, treeSpot }) => {
        const spot = start[id];
        return spot === undefined || (spot?.x === treeSpot?.x && spot?.y === treeSpot?.y);
      });
    }
    case "columnFields": {
      const column = board.columns.find(({ id }) => id === transition.columnId);
      return column !== undefined && hasValues(column, startOf(transition, direction));
    }
    case "columnPlace":
      return isPlacedBetween(board.columns, transition.columnId, transition, direction);
    case "columnPresence": {
      const { id } = transition.column;
      const isThere = board.columns.some((column) => column.id === id);
      // The API only deletes empty columns, so one that got cards meanwhile stays.
      const isEmpty = !board.cards.some(({ columnId }) => columnId === id);
      return isThere === startOf(transition, direction) && isEmpty;
    }
    case "boardFields":
      return hasValues(board, startOf(transition, direction));
    case "ownScale": {
      const { scale } = transition;
      const current = board.scales[scale.kind];
      return startOf(transition, direction)
        ? current.id === scale.id && sameLevels(current.levels, scale.levels)
        : current.boardId === null;
    }
    case "levelFields": {
      const level = ownLevels(board, transition.scale).find(({ id }) => id === transition.levelId);
      return level !== undefined && hasValues(level, startOf(transition, direction));
    }
    case "levelPlace":
      return isPlacedBetween(
        ownLevels(board, transition.scale),
        transition.levelId,
        transition,
        direction,
      );
    case "levelPresence": {
      const { scale, level } = transition;
      const isOwn = board.scales[scale].boardId !== null;
      const isThere = ownLevels(board, scale).some(({ id }) => id === level.id);
      const isFree =
        !isThere ||
        transition.cardsMovedTo !== undefined ||
        !board.cards.some((card) => card[`${scale}Id`] === level.id);
      return isOwn && isThere === startOf(transition, direction) && isFree;
    }
  }
}

/**
 * The write that replays `transition` going `direction`, worked out on `board` as it is now, or
 * undefined when there is none: for how the viewer sorts and arranges it, which is theirs, not
 * the board's, and for places in the tree of cards that are all gone.
 */
export function requestFor(
  board: BoardDetail,
  transition: BoardTransition,
  direction: UndoDirection,
): BoardRequest | undefined {
  switch (transition.kind) {
    case "cardFields": {
      const changes = targetOf(transition, direction);
      const card = board.cards.find(({ id }) => id === transition.cardId);
      const revised =
        "title" in changes || "description" in changes || "unlockCondition" in changes;
      return {
        kind: "editCard",
        edit: {
          cardId: transition.cardId,
          changes,
          revision: revised ? card?.revision : undefined,
        },
      };
    }
    case "cardPlace": {
      const { columnId, beforeId } = targetOf(transition, direction);
      const next = board.cards.find(({ id }) => id === beforeId);
      const stillNext =
        next !== undefined && next.columnId === columnId && next.id !== transition.cardId;
      return {
        kind: "moveCard",
        placement: {
          cardId: transition.cardId,
          columnId,
          beforeId: stillNext ? beforeId : undefined,
        },
      };
    }
    case "cardPresence":
      return targetOf(transition, direction)
        ? { kind: "restoreCard", card: transition.card, links: transition.links }
        : { kind: "deleteCard", cardId: transition.card.id };
    case "columnOrder": {
      const current = cardOrder(board)[transition.columnId] ?? [];
      const target = targetOf(transition, direction).filter((id) => current.includes(id));
      return {
        kind: "arrangeCards",
        arrangement: {
          columnId: transition.columnId,
          cardIds: [...target, ...current.filter((id) => !target.includes(id))],
        },
      };
    }
    case "laneSort":
    case "treeArrangement":
    case "ownTree":
      return undefined;
    case "treeSpots": {
      const onBoard = new Set(board.cards.map(({ id }) => id));
      const spots = Object.entries(targetOf(transition, direction)).filter(([id]) =>
        onBoard.has(id),
      );
      return spots.length === 0
        ? undefined
        : { kind: "placeCards", spots: Object.fromEntries(spots) };
    }
    case "columnFields": {
      const { columnId } = transition;
      return { kind: "editColumn", columnId, changes: targetOf(transition, direction) };
    }
    case "columnPlace": {
      const beforeId = targetOf(transition, direction);
      return { kind: "moveColumn", placement: { columnId: transition.columnId, beforeId } };
    }
    case "columnPresence":
      return targetOf(transition, direction)
        ? { kind: "restoreColumn", column: transition.column }
        : { kind: "deleteColumn", columnId: transition.column.id };
    case "boardFields":
      return { kind: "editBoard", changes: targetOf(transition, direction) };
    case "ownScale":
      return targetOf(transition, direction)
        ? { kind: "restoreScale", scaleId: transition.scale.id }
        : { kind: "shareScale", scale: transition.scale.kind };
    case "levelFields": {
      const { levelId } = transition;
      return { kind: "editLevel", levelId, changes: targetOf(transition, direction) };
    }
    case "levelPlace": {
      const beforeId = targetOf(transition, direction);
      return { kind: "moveLevel", placement: { levelId: transition.levelId, beforeId } };
    }
    case "levelPresence":
      return targetOf(transition, direction)
        ? { kind: "restoreLevel", levelId: transition.level.id }
        : {
            kind: "deleteLevel",
            levelId: transition.level.id,
            moveCardsTo: transition.cardsMovedTo ?? null,
          };
  }
}

/** The board as `request` will leave it, shown until the API answers. */
export function expectedAfter(board: BoardDetail, request: BoardRequest): BoardDetail {
  switch (request.kind) {
    case "editCard":
      return withCardEdited(board, request.edit);
    case "moveCard":
      return applyPlacement(board, request.placement);
    case "deleteCard":
      return withoutCard(board, request.cardId);
    case "restoreCard":
      return withCardRestored(board, request.card, request.links);
    case "arrangeCards":
      return withArrangement(board, request.arrangement);
    case "placeCards":
      return withTreeSpots(board, request.spots);
    case "editColumn":
      return withColumnChanged(board, request.columnId, request.changes);
    case "moveColumn":
      return withColumnMoved(board, request.placement);
    case "deleteColumn":
      return withoutColumn(board, request.columnId);
    case "restoreColumn": {
      const { column } = request;
      const next = board.columns.find(({ position }) => position > column.position);
      return withColumnAdded(board, column, next?.id);
    }
    case "editBoard":
      return { ...board, ...request.changes };
    // Level changes show once the API answers, as when made in the board's settings.
    case "shareScale":
    case "restoreScale":
    case "editLevel":
    case "moveLevel":
    case "deleteLevel":
    case "restoreLevel":
      return board;
  }
}

/**
 * The board with `card` back in its column, and the `links` whose cards are on the board, as the
 * API will restore it. A card whose column is gone goes where new cards go. In its column it
 * gets its place back among the cards the viewer placed, by position; without one, as a card
 * new to the column, it goes first.
 */
export function withCardRestored(
  board: BoardDetail,
  card: Card,
  links: readonly Dependency[],
): BoardDetail {
  if (board.cards.some(({ id }) => id === card.id)) {
    return board;
  }
  const columnId = board.columns.some(({ id }) => id === card.columnId)
    ? card.columnId
    : columnForNewCard(board)?.id;
  if (columnId === undefined) {
    return board;
  }
  const position = columnId === card.columnId ? card.position : null;
  const restored = { ...card, columnId, position };
  const next = board.cards.findIndex(
    (other) =>
      other.columnId === columnId &&
      (position === null || (other.position !== null && other.position > position)),
  );
  const last = board.cards.findLastIndex((other) => other.columnId === columnId);
  const index = next !== -1 ? next : last !== -1 ? last + 1 : board.cards.length;
  const cards = board.cards.toSpliced(index, 0, restored);
  const onBoard = new Set(cards.map(({ id }) => id));
  const dependencies = [
    ...board.dependencies,
    ...links.filter(
      (link) =>
        onBoard.has(link.prerequisiteId) &&
        onBoard.has(link.dependentId) &&
        !board.dependencies.some(
          (edge) =>
            edge.prerequisiteId === link.prerequisiteId && edge.dependentId === link.dependentId,
        ),
    ),
  ];
  return withLocks({ ...board, cards, dependencies });
}

function targetOf<State>(
  transition: { before: State; after: State },
  direction: UndoDirection,
): State {
  return direction === "undo" ? transition.before : transition.after;
}

function startOf<State>(
  transition: { before: State; after: State },
  direction: UndoDirection,
): State {
  return direction === "undo" ? transition.after : transition.before;
}

/**
 * Whether the item `id` is still right before the one the change being replayed put it before,
 * and the one it goes before now is still there.
 */
function isPlacedBetween(
  items: readonly { readonly id: string }[],
  id: string,
  transition: { before: string | undefined; after: string | undefined },
  direction: UndoDirection,
): boolean {
  const target = targetOf(transition, direction);
  const isThere = (wanted: string) => items.some((item) => item.id === wanted);
  return (
    isThere(id) &&
    nextOf(items, id) === startOf(transition, direction) &&
    (target === undefined || isThere(target))
  );
}

/** The levels of the board's own scale of `kind`, or none while it uses its workspace's. */
function ownLevels(board: BoardDetail, kind: CardScale): readonly Level[] {
  const scale = board.scales[kind];
  return scale.boardId === null ? [] : scale.levels;
}

function sameLevels(one: readonly Level[], other: readonly Level[]): boolean {
  return (
    one.length === other.length &&
    one.every((level, index) => {
      const match = other[index];
      return level.id === match?.id && level.name === match.name && level.color === match.color;
    })
  );
}

/** The card's `keys`, as an update would send them, or undefined when it is not on the board. */
function fieldsOf(
  board: BoardDetail,
  cardId: string,
  keys: readonly (keyof CardChanges)[],
): CardChanges | undefined {
  const card = board.cards.find(({ id }) => id === cardId);
  if (card === undefined) {
    return undefined;
  }
  const value = (key: keyof CardChanges) => {
    switch (key) {
      case "tagIds":
        return [...card.tagIds];
      case "prerequisiteIds":
        return prerequisiteIdsOf(board, cardId);
      default:
        return card[key];
    }
  };
  return Object.fromEntries(keys.map((key) => [key, value(key)]));
}

function keysOf(fields: CardChanges): (keyof CardChanges)[] {
  return Object.keys(fields) as (keyof CardChanges)[];
}

function sameFields(one: CardChanges, other: CardChanges): boolean {
  return keysOf(other).every((key) => {
    const mine = one[key];
    const theirs = other[key];
    if (key === "tagIds" || key === "prerequisiteIds") {
      return sameSet(
        mine as readonly string[] | undefined,
        theirs as readonly string[] | undefined,
      );
    }
    return canonicalJson(mine) === canonicalJson(theirs);
  });
}

function sameSet(
  one: readonly string[] | undefined,
  other: readonly string[] | undefined,
): boolean {
  return one?.length === other?.length && (one ?? []).every((item) => other?.includes(item));
}

function sameList(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((item, index) => other[index] === item);
}

function sameSort(one: LaneSort, other: LaneSort): boolean {
  return one.key === other.key && one.order === other.order;
}

function columnName(board: BoardDetail, columnId: string): string {
  return board.columns.find(({ id }) => id === columnId)?.name ?? "a column";
}

/** JSON with object keys in order, so equal values give equal text whatever built them. */
function canonicalJson(value: unknown): string {
  if (value === undefined) {
    return "undefined";
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([first], [second]) => (first < second ? -1 : first > second ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
