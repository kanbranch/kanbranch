import { describe, expect, it } from "vitest";
import { fixtureBoard, IDS } from "./fixture";
import { boardView, cardView, readyCards } from "./views";

describe("boardView", () => {
  it("lists cards column by column, saying what locked ones wait on", () => {
    const view = boardView(fixtureBoard());

    expect(view.columns.map((column) => [column.name, column.category])).toEqual([
      ["To do", "not_started"],
      ["Doing", "active"],
      ["Done", "done"],
    ]);
    expect(view.columns[0]?.cards).toEqual([
      {
        id: IDS.docs,
        number: 3,
        title: "Write the docs",
        locked: false,
        prerequisiteIds: [IDS.design],
      },
      {
        id: IDS.launch,
        number: 4,
        title: "Launch",
        locked: true,
        waitingOn: "Build the API and Write the docs",
        prerequisiteIds: [IDS.api, IDS.docs],
      },
      {
        id: IDS.beta,
        number: 5,
        title: "Beta",
        locked: true,
        waitingOn: "Build the API or Write the docs",
        prerequisiteIds: [IDS.api, IDS.docs],
      },
    ]);
  });
});

describe("cardView", () => {
  it("explains one card with its rule and neighbours", () => {
    const view = cardView(fixtureBoard(), IDS.beta);

    expect(view).toMatchObject({
      number: 5,
      title: "Beta",
      description: "About Beta.",
      column: { name: "To do", category: "not_started" },
      locked: true,
      waitingOn: "Build the API or Write the docs",
      unlockCondition: { type: "any" },
      prerequisites: [
        { id: IDS.api, number: 2, title: "Build the API", category: "active" },
        { id: IDS.docs, number: 3, title: "Write the docs", category: "not_started" },
      ],
      dependents: [],
    });
    expect(cardView(fixtureBoard(), IDS.design).dependents).toEqual([
      { id: IDS.api, number: 2, title: "Build the API", locked: false },
      { id: IDS.docs, number: 3, title: "Write the docs", locked: false },
    ]);
  });

  it("leaves out what an unlocked card waits on", () => {
    expect(cardView(fixtureBoard(), IDS.api)).not.toHaveProperty("waitingOn");
  });

  it("refuses a card that is not on the board", () => {
    expect(() => cardView(fixtureBoard(), "elsewhere")).toThrow(/not on board/);
  });
});

describe("readyCards", () => {
  it("lists unlocked cards that are not done, active ones first", () => {
    expect(readyCards(fixtureBoard())).toEqual({
      inProgress: [{ id: IDS.api, number: 2, title: "Build the API", column: "Doing" }],
      canStart: [{ id: IDS.docs, number: 3, title: "Write the docs", column: "To do" }],
    });
  });
});
