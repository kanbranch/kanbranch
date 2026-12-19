import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { cardLevels } from "./card-levels";

describe("cardLevels", () => {
  it("gives the levels a card is rated with, priority first", () => {
    const board = fixtureBoard();
    const [first] = board.cards;
    if (first === undefined) throw new Error("The fixture board has no cards.");

    expect(cardLevels(board, { ...first, priorityId: "high", complexityId: "xs" })).toMatchObject([
      { kind: "priority", level: { name: "High" } },
      { kind: "complexity", level: { name: "XS" } },
    ]);
  });

  it("leaves out levels that are unset or no longer on the board", () => {
    const board = fixtureBoard();
    const [first] = board.cards;
    if (first === undefined) throw new Error("The fixture board has no cards.");

    expect(cardLevels(board, first)).toEqual([]);
    expect(cardLevels(board, { ...first, priorityId: "deleted", complexityId: "m" })).toMatchObject(
      [{ kind: "complexity", level: { name: "M" } }],
    );
  });
});
