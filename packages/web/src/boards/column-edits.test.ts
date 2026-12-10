import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import {
  categoryVerdict,
  columnChanges,
  columnOf,
  defaultBeforeId,
  lockedCardsNote,
  neighborPlacement,
  PENDING_COLUMN_ID,
  pendingColumn,
  titlesText,
  withColumnAdded,
  withColumnChanged,
  withColumnMoved,
  withoutColumn,
} from "./column-edits";

const columnIds = (board: ReturnType<typeof fixtureBoard>) => board.columns.map(({ id }) => id);
const lockedIds = (board: ReturnType<typeof fixtureBoard>) =>
  board.cards.filter((card) => card.locked).map(({ id }) => id);

describe("defaultBeforeId", () => {
  // Columns: todo (not started), doing (active), done (done), archive (done).
  const board = fixtureBoard();

  it("puts a new column after the last one of its category", () => {
    expect(defaultBeforeId(board, "not_started")).toBe("doing");
    expect(defaultBeforeId(board, "active")).toBe("done");
  });

  it("puts a new done column last", () => {
    expect(defaultBeforeId(board, "done")).toBeUndefined();
  });
});

describe("columnChanges", () => {
  const todo = columnOf(fixtureBoard(), "todo");

  it("sends only what changed, with the name trimmed", () => {
    expect(columnChanges(todo, { name: " Backlog ", category: "not_started" })).toEqual({
      name: "Backlog",
    });
    expect(columnChanges(todo, { name: "To do", category: "active" })).toEqual({
      category: "active",
    });
    expect(columnChanges(todo, { name: " To do", category: "not_started" })).toBeUndefined();
  });
});

describe("neighborPlacement", () => {
  const board = fixtureBoard();

  it("moves left to before the left neighbor", () => {
    expect(neighborPlacement(board, "done", "left")).toEqual({
      columnId: "done",
      beforeId: "doing",
    });
  });

  it("moves right to before the column after the right neighbor, or last", () => {
    expect(neighborPlacement(board, "todo", "right")).toEqual({
      columnId: "todo",
      beforeId: "done",
    });
    expect(neighborPlacement(board, "done", "right")).toEqual({
      columnId: "done",
      beforeId: undefined,
    });
  });

  it("has nowhere to go at either end", () => {
    expect(neighborPlacement(board, "todo", "left")).toBeUndefined();
    expect(neighborPlacement(board, "archive", "right")).toBeUndefined();
  });

  it("refuses a column that is not on the board", () => {
    expect(() => neighborPlacement(board, "nowhere", "left")).toThrow(/not on board/);
  });
});

describe("board after column edits", () => {
  it("adds a pending column where it was asked for", () => {
    const board = fixtureBoard();
    const column = pendingColumn(board, { name: " Review ", category: "active" });

    expect(column).toMatchObject({ id: PENDING_COLUMN_ID, name: "Review", category: "active" });
    expect(columnIds(withColumnAdded(board, column, "done"))).toEqual([
      "todo",
      "doing",
      PENDING_COLUMN_ID,
      "done",
      "archive",
    ]);
    expect(columnIds(withColumnAdded(board, column, undefined)).at(-1)).toBe(PENDING_COLUMN_ID);
  });

  it("moves a column", () => {
    const board = fixtureBoard();

    expect(columnIds(withColumnMoved(board, { columnId: "todo", beforeId: "done" }))).toEqual([
      "doing",
      "todo",
      "done",
      "archive",
    ]);
    expect(columnIds(withColumnMoved(board, { columnId: "todo", beforeId: undefined }))).toEqual([
      "doing",
      "done",
      "archive",
      "todo",
    ]);
  });

  it("recomputes locks when a category changes", () => {
    // "spec" is in Done; "docs" waits on it, so "docs" is unlocked until Done stops counting.
    const board = fixtureBoard();
    expect(lockedIds(board)).not.toContain("docs");

    const changed = withColumnChanged(board, "done", { category: "active", name: "Checking" });

    expect(columnOf(changed, "done")).toMatchObject({ name: "Checking", category: "active" });
    expect(lockedIds(changed)).toContain("docs");
  });

  it("removes a column", () => {
    expect(columnIds(withoutColumn(fixtureBoard(), "archive"))).toEqual(["todo", "doing", "done"]);
  });
});

describe("categoryVerdict", () => {
  // To do holds "launch" (any of "docs" or "api"); In progress holds "api" (waits on "repo").
  const judged = (
    board: ReturnType<typeof fixtureBoard>,
    columnId: string,
    category: "not_started" | "active" | "done",
  ) => {
    const { verdict, lockedCards } = categoryVerdict(board, columnId, category);
    return { verdict, locked: lockedCards.map(({ id }) => id) };
  };

  it("blocks a later category that leaves cards locked, judged as the change leaves them", () => {
    const board = fixtureBoard();

    expect(judged(board, "todo", "active")).toEqual({ verdict: "blocked", locked: ["launch"] });
    expect(judged(board, "doing", "done")).toEqual({ verdict: "blocked", locked: ["api"] });
    // "docs" becomes done with its column, which meets the rule of "launch".
    expect(judged(board, "todo", "done")).toEqual({ verdict: "allowed", locked: [] });
  });

  it("always allows going back, and only warns on a board that warns", () => {
    expect(judged(fixtureBoard(), "doing", "not_started").verdict).toBe("allowed");
    expect(judged({ ...fixtureBoard(), lockPolicy: "warn" }, "todo", "active")).toEqual({
      verdict: "warned",
      locked: ["launch"],
    });
  });
});

describe("lockedCardsNote", () => {
  it("says what the policy does about the cards left locked", () => {
    expect(lockedCardsNote(["Launch"], "blocked")).toBe(
      '"Launch" would still be locked, and this board keeps locked cards from moving forward. Finish what it waits on, or move it to another column first.',
    );
    expect(lockedCardsNote(["Launch", "Ship"], "blocked")).toMatch(
      /^"Launch" and "Ship" would .* Finish what they wait on, or move them/,
    );
    expect(lockedCardsNote(["Launch"], "warned")).toBe(
      '"Launch" would still be locked. This board lets locked cards move forward anyway.',
    );
    expect(lockedCardsNote(["Launch"], "allowed")).toBeUndefined();
  });
});

describe("titlesText", () => {
  it("quotes titles, naming at most three", () => {
    expect(titlesText(["A"])).toBe('"A"');
    expect(titlesText(["A", "B", "C"])).toBe('"A", "B" and "C"');
    expect(titlesText(["A", "B", "C", "D", "E"])).toBe('"A", "B", "C" and 2 more');
  });
});
