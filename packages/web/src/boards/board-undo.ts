import type { BoardDetail, Card, Dependency } from "@kanbranch/api-client";
import { cardOrder } from "./board-lanes";
import { withLocks } from "./board-locks";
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
import { withDependency, withoutDependency } from "./dependency-edits";
import { type LaneSort, type LaneSorts, laneSortOf } from "./lane-sorts";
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
    };

/** One thing someone did on a board, which one press of Ctrl+Z takes back. */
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
  | { readonly kind: "arrangeCards"; readonly arrangement: ColumnArrangement };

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

/**
 * Whether `board`, and the viewer's `sorts`, are still as `transition` left them: as after it,
 * to undo it, or as before it, to redo it. When someone changed them since, replaying it would
 * overwrite their change.
 */
export function isUnchangedFor(
  board: BoardDetail,
  transition: BoardTransition,
  direction: UndoDirection,
  sorts: LaneSorts,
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
      return sameSort(laneSortOf(sorts, transition.columnId), startOf(transition, direction));
  }
}

/**
 * The write that replays `transition` going `direction`, worked out on `board` as it is now, or
 * undefined for the viewer's sorts, which this browser keeps.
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
      return undefined;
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
  }
}

/**
 * The board with `card` back in its column, among its siblings by position, and the `links`
 * whose cards are on the board, as the API will restore it. A card whose column is gone goes
 * where new cards go.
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
  const restored = { ...card, columnId };
  const next = board.cards.findIndex(
    (other) => other.columnId === columnId && other.position > restored.position,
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
