import { describe, expect, it, onTestFinished, vi } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { cardOrder } from "./board-lanes";
import {
  applyPlacement,
  changedPlacement,
  closedColumns,
  mayDropInto,
  movesTogether,
  moveVerdict,
  withArrangement,
  withDragged,
} from "./card-moves";

describe("changedPlacement", () => {
  it("is undefined while the card stays where it was", () => {
    const board = fixtureBoard();
    for (const card of board.cards) {
      expect(changedPlacement(board, cardOrder(board), card.id)).toBeUndefined();
    }
  });

  it("names the sibling a reordered card now precedes", () => {
    const board = fixtureBoard();
    const order = { ...cardOrder(board), todo: ["launch", "repo", "docs"] };

    expect(changedPlacement(board, order, "launch")).toEqual({
      cardId: "launch",
      columnId: "todo",
      beforeId: "repo",
    });
  });

  it("places a card last when nothing follows it, such as in an empty column", () => {
    const board = fixtureBoard();
    const order = { ...cardOrder(board), todo: ["repo", "launch"], archive: ["docs"] };

    expect(changedPlacement(board, order, "docs")).toEqual({
      cardId: "docs",
      columnId: "archive",
      beforeId: undefined,
    });
  });
});

describe("withDragged", () => {
  // "launch" is dragged from the end of To do to between "repo" and "docs".
  const order = { ...cardOrder(fixtureBoard()), todo: ["repo", "launch", "docs"] };

  function boardWithout(cardId: string) {
    const board = fixtureBoard();
    return { ...board, cards: board.cards.filter((card) => card.id !== cardId) };
  }

  it("keeps the card where the drag has it while the board stays the same", () => {
    expect(withDragged(cardOrder(fixtureBoard()), order, "launch")).toEqual(order);
  });

  it("keeps the card below the same one when others move around it", () => {
    const board = applyPlacement(fixtureBoard(), {
      cardId: "api",
      columnId: "todo",
      beforeId: "repo",
    });
    expect(withDragged(cardOrder(board), order, "launch")).toMatchObject({
      todo: ["api", "repo", "launch", "docs"],
      doing: [],
    });
  });

  it("puts the card below the nearest one above that is still there, or first", () => {
    const last = { ...order, todo: ["repo", "docs", "launch"] };
    expect(withDragged(cardOrder(boardWithout("docs")), last, "launch").todo).toEqual([
      "repo",
      "launch",
    ]);
    expect(withDragged(cardOrder(boardWithout("repo")), order, "launch").todo).toEqual([
      "launch",
      "docs",
    ]);
  });

  it("keeps the card in the column it was dragged to when someone else moves it", () => {
    const dragged = { ...order, todo: ["repo", "docs"], archive: ["launch"] };
    const board = applyPlacement(fixtureBoard(), {
      cardId: "launch",
      columnId: "doing",
      beforeId: "api",
    });
    expect(withDragged(cardOrder(board), dragged, "launch")).toMatchObject({
      todo: ["repo", "docs"],
      doing: ["api"],
      archive: ["launch"],
    });
  });

  it("is the board's own order once the card or its column is gone", () => {
    const withoutCard = boardWithout("launch");
    expect(withDragged(cardOrder(withoutCard), order, "launch")).toEqual(cardOrder(withoutCard));

    const dragged = { ...order, todo: ["repo", "docs"], archive: ["launch"] };
    const board = fixtureBoard();
    const withoutColumn = {
      ...board,
      columns: board.columns.filter((column) => column.id !== "archive"),
    };
    expect(withDragged(cardOrder(withoutColumn), dragged, "launch")).toEqual(
      cardOrder(withoutColumn),
    );
  });
});

describe("mayDropInto", () => {
  it("refuses only what the lock policy blocks", () => {
    const board = fixtureBoard();
    expect(mayDropInto(board, "api", "done")).toBe(false);
    expect(mayDropInto(board, "api", "todo")).toBe(true);
    expect(mayDropInto({ ...board, lockPolicy: "warn" }, "api", "done")).toBe(true);
  });

  it("lets a card that is no longer on the board pass", () => {
    expect(mayDropInto(fixtureBoard(), "gone", "done")).toBe(true);
  });
});

describe("movesTogether", () => {
  const board = fixtureBoard();
  const idsOf = (moves: ReturnType<typeof movesTogether>) => moves?.map(({ cardId }) => cardId);

  it("takes cards forward after those they require, which may unlock them", () => {
    expect(movesTogether(board, ["api"], "done")).toBeUndefined();
    expect(idsOf(movesTogether(board, ["api", "repo"], "done"))).toEqual(["repo", "api"]);
    expect(movesTogether(board, ["launch", "api"], "done")).toBeUndefined();
  });

  it("takes them back in the other order, and leaves those already there", () => {
    const done = {
      ...board,
      cards: board.cards.map((card) => ({ ...card, columnId: "done", locked: false })),
    };
    expect(idsOf(movesTogether(done, ["repo", "api"], "todo"))).toEqual(["api", "repo"]);
    expect(movesTogether(done, ["repo", "api"], "done")).toEqual([]);
  });
});

describe("closedColumns", () => {
  it("names the columns of later categories a locked card can't go to on a blocking board", () => {
    const board = fixtureBoard();
    expect(closedColumns(board, "api")).toEqual(new Set(["done", "archive"]));
    expect(closedColumns(board, "docs")).toEqual(new Set());
    expect(closedColumns({ ...board, lockPolicy: "warn" }, "api")).toEqual(new Set());
  });
});

describe("moveVerdict", () => {
  it("blocks a locked card moving forward on a blocking board, and warns on a warning one", () => {
    const board = fixtureBoard();
    expect(moveVerdict(board, "api", "done")).toBe("blocked");
    expect(moveVerdict({ ...board, lockPolicy: "warn" }, "api", "done")).toBe("warned");
  });

  it("allows moving back, and any move of an unlocked card", () => {
    const board = fixtureBoard();
    expect(moveVerdict(board, "api", "todo")).toBe("allowed");
    expect(moveVerdict(board, "repo", "done")).toBe("allowed");
  });
});

describe("applyPlacement", () => {
  it("moves the card and unlocks the cards that waited on it", () => {
    const moved = applyPlacement(fixtureBoard(), {
      cardId: "repo",
      columnId: "done",
      beforeId: undefined,
    });

    expect(cardOrder(moved)).toMatchObject({ todo: ["docs", "launch"], done: ["spec", "repo"] });
    const locked = moved.cards.filter((card) => card.locked).map((card) => card.id);
    expect(locked).toEqual(["launch"]);
  });

  it("puts the card before the named sibling", () => {
    const moved = applyPlacement(fixtureBoard(), {
      cardId: "docs",
      columnId: "done",
      beforeId: "spec",
    });

    expect(cardOrder(moved)).toMatchObject({ todo: ["repo", "launch"], done: ["docs", "spec"] });
    expect(moved.cards.find((card) => card.id === "launch")?.locked).toBe(false);
  });

  it("marks the card changed now, as the API does", () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-20T09:00:00.000Z") });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const moved = applyPlacement(fixtureBoard(), {
      cardId: "docs",
      columnId: "done",
      beforeId: undefined,
    });

    expect(moved.cards.find((card) => card.id === "docs")?.updatedAt).toBe(
      "2026-12-20T09:00:00.000Z",
    );
    expect(moved.cards.find((card) => card.id === "repo")?.updatedAt).toBe(
      fixtureBoard().updatedAt,
    );
  });

  it("refuses a sibling that is not on the board", () => {
    expect(() =>
      applyPlacement(fixtureBoard(), { cardId: "docs", columnId: "done", beforeId: "gone" }),
    ).toThrow(/gone/);
  });
});

describe("withArrangement", () => {
  it("orders the column's cards as named, the others after them, and leaves other columns", () => {
    const board = fixtureBoard();
    const arranged = withArrangement(board, { columnId: "todo", cardIds: ["launch", "repo"] });

    expect(cardOrder(arranged)).toEqual({ ...cardOrder(board), todo: ["launch", "repo", "docs"] });
    expect(arranged.cards.find((card) => card.id === "launch")).toEqual(
      board.cards.find((card) => card.id === "launch"),
    );
  });
});
