import type { BoardDetail, Scale } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import {
  type BoardRequest,
  type BoardTransition,
  expectedAfter,
  isUnchangedFor,
  requestFor,
  type UndoDirection,
  type UndoStep,
  type ViewerChoices,
} from "./board-undo";
import { columnOf, withColumnChanged, withColumnMoved, withoutColumn } from "./column-edits";
import { EMPTY_OWN_TREE } from "./own-tree";
import {
  boardEditingStep,
  columnAddingStep,
  columnDeletingStep,
  columnEditingStep,
  columnMovingStep,
  levelAddingStep,
  levelDeletingStep,
  levelEditingStep,
  levelMovingStep,
  scaleOwningStep,
  scaleSharingStep,
} from "./setup-undo";
import { CUSTOM_ARRANGEMENT } from "./tree-arrangement";

const CHOICES: ViewerChoices = {
  laneSorts: {},
  treeArrangement: CUSTOM_ARRANGEMENT,
  ownTree: EMPTY_OWN_TREE,
};

function only(step: UndoStep | undefined): BoardTransition {
  const transition = step?.transitions[0];
  if (transition === undefined || step?.transitions.length !== 1) {
    throw new Error("Expected a step of one transition.");
  }
  return transition;
}

/** Whether `step` can be replayed on `board`. */
function canReplay(
  board: BoardDetail,
  step: UndoStep | undefined,
  direction: UndoDirection,
): boolean {
  return isUnchangedFor(board, only(step), direction, CHOICES);
}

function request(
  board: BoardDetail,
  step: UndoStep | undefined,
  direction: UndoDirection,
): BoardRequest {
  const found = requestFor(board, only(step), direction);
  if (found === undefined) throw new Error("Expected a request.");
  return found;
}

const board = fixtureBoard();
const columnIds = ({ columns }: BoardDetail) => columns.map(({ id }) => id);

describe("columns", () => {
  it("come back after a delete, where they were, and go again", () => {
    const step = columnDeletingStep(board, "archive");
    const deleted = withoutColumn(board, "archive");

    expect(step?.action).toBe("deleting the column Archive");
    expect(canReplay(deleted, step, "undo")).toBe(true);
    expect(canReplay(board, step, "undo")).toBe(false);
    const restore = request(deleted, step, "undo");
    expect(restore).toEqual({ kind: "restoreColumn", column: columnOf(board, "archive") });
    expect(columnIds(expectedAfter(deleted, restore))).toEqual(columnIds(board));
    expect(request(board, step, "redo")).toEqual({ kind: "deleteColumn", columnId: "archive" });
  });

  it("stay when they got cards since they were added", () => {
    const step = columnAddingStep(columnOf(board, "archive"));

    expect(canReplay(board, step, "undo")).toBe(true);
    expect(canReplay(board, columnAddingStep(columnOf(board, "todo")), "undo")).toBe(false);
  });

  it("get their name and category back, unless they changed since", () => {
    const changes = { name: "Backlog", category: "active" } as const;
    const step = columnEditingStep(board, "todo", changes);
    const edited = withColumnChanged(board, "todo", changes);

    expect(step?.action).toBe("renaming the column To do to Backlog");
    expect(columnEditingStep(board, "todo", { category: "done" })?.action).toBe(
      "changing the column To do",
    );
    expect(canReplay(edited, step, "undo")).toBe(true);
    expect(request(edited, step, "undo")).toEqual({
      kind: "editColumn",
      columnId: "todo",
      changes: { name: "To do", category: "not_started" },
    });
    expect(canReplay(withColumnChanged(edited, "todo", { name: "Ideas" }), step, "undo")).toBe(
      false,
    );
  });

  it("go back to their place while their neighbors are the same", () => {
    const placement = { columnId: "todo", beforeId: "archive" };
    const step = columnMovingStep(board, placement);
    const moved = withColumnMoved(board, placement);

    expect(canReplay(moved, step, "undo")).toBe(true);
    const back = request(moved, step, "undo");
    expect(back).toEqual({
      kind: "moveColumn",
      placement: { columnId: "todo", beforeId: "doing" },
    });
    expect(columnIds(expectedAfter(moved, back))).toEqual(columnIds(board));
    expect(canReplay(withoutColumn(moved, "doing"), step, "undo")).toBe(false);
    const movedOn = withColumnMoved(moved, { columnId: "todo", beforeId: undefined });
    expect(canReplay(movedOn, step, "undo")).toBe(false);
  });
});

describe("board settings", () => {
  it("go back to what they were", () => {
    const step = boardEditingStep(board, { lockPolicy: "warn" });
    const edited: BoardDetail = { ...board, lockPolicy: "warn", name: "Renamed since" };

    expect(step.action).toBe("setting moving locked cards to Warn");
    expect(boardEditingStep(board, { name: "Q3" }).action).toBe("renaming the board to Q3");
    expect(canReplay(edited, step, "undo")).toBe(true);
    expect(request(edited, step, "undo")).toEqual({
      kind: "editBoard",
      changes: { lockPolicy: "block" },
    });
    expect(canReplay(board, step, "undo")).toBe(false);
  });
});

describe("levels of a board's own", () => {
  const own: Scale = { ...board.scales.priority, id: "own", boardId: board.id };
  const withScale = (scale: Scale): BoardDetail => ({
    ...board,
    scales: { ...board.scales, priority: scale },
  });
  const owning = withScale(own);
  const [low, medium, high, urgent] = own.levels;
  if (!low || !medium || !high || !urgent) throw new Error("Expected four levels.");

  it("go and come back whole, unless they changed since", () => {
    const given = scaleOwningStep(own);
    expect(given.action).toBe("giving the board its own priority levels");
    expect(canReplay(owning, given, "undo")).toBe(true);
    expect(request(owning, given, "undo")).toEqual({ kind: "shareScale", scale: "priority" });
    expect(request(board, given, "redo")).toEqual({ kind: "restoreScale", scaleId: "own" });
    const renamed = { ...own, levels: [{ ...low, name: "Minor" }, medium, high, urgent] };
    expect(canReplay(withScale(renamed), given, "undo")).toBe(false);

    const shared = scaleSharingStep(own);
    expect(canReplay(board, shared, "undo")).toBe(true);
    expect(request(board, shared, "undo")).toEqual({ kind: "restoreScale", scaleId: "own" });
  });

  it("are renamed, recolored and moved back", () => {
    const renaming = levelEditingStep(own, "low", { name: "Minor" });
    const renamed = withScale({
      ...own,
      levels: [{ ...low, name: "Minor" }, medium, high, urgent],
    });
    expect(renaming?.action).toBe("renaming the priority level Low to Minor");
    expect(canReplay(renamed, renaming, "undo")).toBe(true);
    expect(canReplay(owning, renaming, "undo")).toBe(false);
    expect(request(renamed, renaming, "undo")).toEqual({
      kind: "editLevel",
      levelId: "low",
      changes: { name: "Low" },
    });

    const moving = levelMovingStep(own, { levelId: "low", beforeId: "high" });
    const moved = withScale({ ...own, levels: [medium, low, high, urgent] });
    expect(canReplay(moved, moving, "undo")).toBe(true);
    expect(request(moved, moving, "undo")).toEqual({
      kind: "moveLevel",
      placement: { levelId: "low", beforeId: "medium" },
    });
  });

  it("come back after a delete, which moves their cards again when redone", () => {
    const deleting = levelDeletingStep(own, "high", "medium");
    const deleted = withScale({ ...own, levels: [low, medium, urgent] });
    expect(canReplay(deleted, deleting, "undo")).toBe(true);
    expect(canReplay(board, deleting, "undo")).toBe(false);
    expect(request(deleted, deleting, "undo")).toEqual({ kind: "restoreLevel", levelId: "high" });
    expect(request(owning, deleting, "redo")).toEqual({
      kind: "deleteLevel",
      levelId: "high",
      moveCardsTo: "medium",
    });
  });

  it("stay when cards were rated with them since they were added", () => {
    const adding = levelAddingStep(own, high);
    const rated: BoardDetail = {
      ...owning,
      cards: owning.cards.map((card) => ({ ...card, priorityId: "high" })),
    };
    expect(canReplay(owning, adding, "undo")).toBe(true);
    expect(request(owning, adding, "undo")).toMatchObject({ kind: "deleteLevel", levelId: "high" });
    expect(canReplay(rated, adding, "undo")).toBe(false);
  });
});
