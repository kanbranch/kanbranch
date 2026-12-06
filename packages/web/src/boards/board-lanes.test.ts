import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { boardLanes, cardOrder } from "./board-lanes";

describe("boardLanes", () => {
  it("puts every column in order, with its cards in order", () => {
    const lanes = boardLanes(fixtureBoard());

    expect(lanes.map((lane) => [lane.column.id, lane.tiles.map((tile) => tile.card.id)])).toEqual([
      ["todo", ["repo", "docs", "launch"]],
      ["doing", ["api"]],
      ["done", ["spec"]],
      ["archive", []],
    ]);
  });

  it("follows the order a drag is previewing", () => {
    const board = fixtureBoard();
    const lanes = boardLanes(board, {
      ...cardOrder(board),
      todo: ["docs"],
      archive: ["launch", "repo"],
    });

    expect(lanes.map((lane) => lane.tiles.map((tile) => tile.card.id))).toEqual([
      ["docs"],
      ["api"],
      ["spec"],
      ["launch", "repo"],
    ]);
  });

  it("says what a locked card waits on, under the default or a custom rule", () => {
    const tiles = boardLanes(fixtureBoard()).flatMap((lane) => lane.tiles);
    const waitingOn = Object.fromEntries(tiles.map((tile) => [tile.card.id, tile.waitingOn]));

    expect(waitingOn).toEqual({
      repo: undefined,
      docs: undefined,
      launch: "Write the docs or Build the API",
      api: "Set up the repository",
      spec: undefined,
    });
  });

  it("refuses a card in a column that is not on the board", () => {
    const board = fixtureBoard();
    const stray = board.cards[0];
    if (stray === undefined) throw new Error("Fixture has no cards.");
    board.cards = [{ ...stray, columnId: "gone" }];

    expect(() => boardLanes(board)).toThrow(/column gone/);
  });
});
