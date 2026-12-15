import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { effectiveRule, prerequisiteIdsOf } from "./unlock-rules";

function cardOf(board: ReturnType<typeof fixtureBoard>, id: string) {
  const card = board.cards.find((candidate) => candidate.id === id);
  if (card === undefined) throw new Error(`Fixture has no card ${id}.`);
  return card;
}

describe("prerequisiteIdsOf", () => {
  it("lists what a card requires in board order", () => {
    expect(prerequisiteIdsOf(fixtureBoard(), "api")).toEqual(["spec", "repo"]);
    expect(prerequisiteIdsOf(fixtureBoard(), "repo")).toEqual([]);
  });
});

describe("effectiveRule", () => {
  it("is the card's own rule, or every prerequisite done", () => {
    const board = fixtureBoard();

    expect(effectiveRule(board, cardOf(board, "launch"))).toEqual(
      cardOf(board, "launch").unlockCondition,
    );
    expect(effectiveRule(board, cardOf(board, "api"))).toEqual({
      type: "all",
      conditions: [
        { type: "cardDone", card: "spec" },
        { type: "cardDone", card: "repo" },
      ],
    });
  });
});
