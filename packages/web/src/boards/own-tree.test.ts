import type { SavedTree } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import {
  EMPTY_OWN_TREE,
  hasUnsavedTree,
  isAsSaved,
  ownTreeFromStorage,
  spotsFrom,
  storedOwnTree,
} from "./own-tree";
import { withTreeSpots } from "./tree-spots";

const GROUP = { id: "g1", name: "Backend", x: 0, y: 0, width: 400, height: 200 };
const SAVED: SavedTree = {
  id: "saved",
  boardId: "board",
  name: "Release",
  spots: { spec: { x: 0, y: 40 }, gone: { x: 0, y: 0 } },
  groups: [GROUP],
  createdAt: "2026-12-06T10:00:00.000Z",
  updatedAt: "2026-12-06T10:00:00.000Z",
};

describe("the viewer's own tree", () => {
  it("reads back what it keeps, and nothing from what it can't read", () => {
    const ownTree = { groups: [GROUP], savedId: "saved" };
    expect(ownTreeFromStorage(storedOwnTree(ownTree))).toEqual(ownTree);
    for (const stored of [null, "", "{", "[]", "3", '{"groups":[{"id":"g1"}],"savedId":4}']) {
      expect(ownTreeFromStorage(stored)).toEqual(EMPTY_OWN_TREE);
    }
  });

  it("is as saved until a card or a group differs", () => {
    const board = fixtureBoard();
    const opened = withTreeSpots(board, spotsFrom(board, SAVED));
    expect(isAsSaved(opened, [GROUP], SAVED)).toBe(true);
    expect(isAsSaved(opened, [{ ...GROUP, name: "API" }], SAVED)).toBe(false);
    expect(isAsSaved(opened, [{ ...GROUP, locked: true }], SAVED)).toBe(false);
    expect(isAsSaved(withTreeSpots(opened, { api: { x: 0, y: 0 } }), [GROUP], SAVED)).toBe(false);
    expect(isAsSaved(withTreeSpots(opened, { spec: null }), [GROUP], SAVED)).toBe(false);
  });

  it("has something to lose only when no saved one keeps it", () => {
    const board = fixtureBoard();
    const opened = withTreeSpots(board, spotsFrom(board, SAVED));
    expect(hasUnsavedTree(board, [], [])).toBe(false);
    expect(hasUnsavedTree(board, [GROUP], [])).toBe(true);
    expect(hasUnsavedTree(opened, [GROUP], [])).toBe(true);
    expect(hasUnsavedTree(opened, [GROUP], [SAVED])).toBe(false);
  });
});
