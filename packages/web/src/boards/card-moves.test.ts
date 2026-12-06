import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { cardOrder } from "./board-lanes";
import { applyPlacement, changedPlacement, moveVerdict } from "./card-moves";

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

  it("refuses a sibling that is not on the board", () => {
    expect(() =>
      applyPlacement(fixtureBoard(), { cardId: "docs", columnId: "done", beforeId: "gone" }),
    ).toThrow(/gone/);
  });
});
