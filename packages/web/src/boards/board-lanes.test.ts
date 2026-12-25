import type { BoardDetail, UnlockCondition } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { type Blockers, blockersOf, boardLanes, cardOrder, cardTiles } from "./board-lanes";

/** What blocks the fixture's "launch", with `rule` instead of its own. */
function launchBlockers(rule?: UnlockCondition): Blockers | undefined {
  const board: BoardDetail = fixtureBoard();
  const launch = board.cards.find(({ id }) => id === "launch");
  if (launch === undefined) throw new Error("Fixture has no launch card.");
  return blockersOf(board, rule === undefined ? launch : { ...launch, unlockCondition: rule });
}

describe("blockersOf", () => {
  const spec = { type: "cardDone", card: "spec" } as const;
  const docs = { type: "cardDone", card: "docs" } as const;
  const api = { type: "cardDone", card: "api" } as const;

  it("lists the cards still to be done, with their columns", () => {
    const blockers = launchBlockers({ type: "all", conditions: [spec, api, docs] });

    expect(blockers?.cards.map(({ card, column }) => [card.title, column.name])).toEqual([
      ["Build the API", "In progress"],
      ["Write the docs", "To do"],
    ]);
    expect(blockers?.enough).toBeUndefined();
  });

  it("says what is enough when it doesn't take every card", () => {
    expect(launchBlockers()?.enough).toBe("Write the docs or Build the API");
    expect(
      launchBlockers({ type: "atLeast", count: 2, conditions: [spec, docs, api] })?.enough,
    ).toBe("Write the docs or Build the API");
  });

  it("finds that nested groups need every card", () => {
    const nested = launchBlockers({
      type: "all",
      conditions: [docs, { type: "all", conditions: [spec, api] }],
    });

    expect(nested?.cards.map(({ card }) => card.id)).toEqual(["docs", "api"]);
    expect(nested?.enough).toBeUndefined();
  });

  it("leaves out a card that is gone, which still counts as not done", () => {
    const gone = { type: "cardDone", card: "gone" } as const;
    const blockers = launchBlockers({ type: "all", conditions: [gone, docs] });

    expect(blockers?.cards.map(({ card }) => card.id)).toEqual(["docs"]);
  });

  it("finds nothing for an unlocked card", () => {
    const board = fixtureBoard();
    const docsCard = board.cards.find(({ id }) => id === "docs");
    if (docsCard === undefined) throw new Error("Fixture has no docs card.");
    expect(blockersOf(board, docsCard)).toBeUndefined();
  });
});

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

  it("keeps the tiles it is given, whatever the order", () => {
    const board = fixtureBoard();
    const tiles = cardTiles(board);
    const lanes = boardLanes(board, { ...cardOrder(board), todo: ["docs"], done: ["repo"] }, tiles);

    expect(lanes[0]?.tiles[0]).toBe(tiles.get("docs"));
    expect(lanes[2]?.tiles[0]).toBe(tiles.get("repo"));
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
