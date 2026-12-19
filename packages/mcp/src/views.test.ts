import type { BoardDetail } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard, IDS } from "./fixture";
import { boardView, cardView, descriptionStart, readyCards } from "./views";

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
        description: "About Write the docs.",
        locked: false,
        prerequisiteIds: [IDS.design],
      },
      {
        id: IDS.launch,
        number: 4,
        title: "Launch",
        description: "About Launch.",
        locked: true,
        waitingOn: "Build the API and Write the docs",
        prerequisiteIds: [IDS.api, IDS.docs],
      },
      {
        id: IDS.beta,
        number: 5,
        title: "Beta",
        description: "About Beta.",
        locked: true,
        waitingOn: "Build the API or Write the docs",
        prerequisiteIds: [IDS.api, IDS.docs],
      },
    ]);
  });

  it("gives the start of long descriptions, or all of them when asked", () => {
    const board = fixtureBoard();
    const long = `**web:** ${"word ".repeat(60)}\n\n- the end`;
    board.cards = board.cards.map((card) =>
      card.id === IDS.docs ? { ...card, description: long } : card,
    );

    const shortened = boardView(board).columns[0]?.cards[0]?.description;
    const whole = boardView(board, true).columns[0]?.cards[0]?.description;

    expect(shortened).toBe(descriptionStart(long));
    expect(whole).toBe(long);
  });
});

describe("levels", () => {
  /** The fixture board with Write the docs rated High priority. */
  function ratedBoard(): BoardDetail {
    const board = fixtureBoard();
    board.cards = board.cards.map((card) =>
      card.id === IDS.docs ? { ...card, priorityId: IDS.high } : card,
    );
    return board;
  }

  it("lists a board's levels and names those its cards have", () => {
    const view = boardView(ratedBoard());

    expect(view.levels).toEqual({ priority: ["Low", "High"], complexity: ["S", "L"] });
    expect(view.columns[0]?.cards[0]).toMatchObject({ title: "Write the docs", priority: "High" });
    expect(view.columns[0]?.cards[0]).not.toHaveProperty("complexity");
    expect(readyCards(ratedBoard()).canStart).toEqual([
      { id: IDS.docs, number: 3, title: "Write the docs", priority: "High", column: "To do" },
    ]);
  });

  it("gives a card's levels, or null for none", () => {
    expect(cardView(ratedBoard(), IDS.docs)).toMatchObject({
      priority: "High",
      complexity: null,
    });
  });
});

describe("descriptionStart", () => {
  it("keeps a short description, on one line", () => {
    expect(descriptionStart("Plan it.\n\n- Build it\n- Ship it")).toBe(
      "Plan it. - Build it - Ship it",
    );
    expect(descriptionStart("")).toBe("");
  });

  it("cuts a long one after a whole word", () => {
    const start = descriptionStart(`${"word ".repeat(60)}end`);

    expect(start).toBe(`${"word ".repeat(39)}word…`);
    expect(start.length).toBeLessThanOrEqual(201);
  });

  it("cuts a long word where it must", () => {
    expect(descriptionStart("x".repeat(300))).toBe(`${"x".repeat(200)}…`);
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
