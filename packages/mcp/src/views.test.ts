import type { BoardDetail, WorkspaceCard } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard, IDS } from "./fixture";
import {
  boardView,
  cardDetail,
  cardView,
  descriptionStart,
  foundCards,
  passageWith,
  readyCards,
} from "./views";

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

describe("tags", () => {
  /** The fixture board with Write the docs tagged UI and bug. */
  function taggedBoard(): BoardDetail {
    const board = fixtureBoard();
    board.cards = board.cards.map((card) =>
      card.id === IDS.docs ? { ...card, tagIds: [IDS.ui, IDS.bug] } : card,
    );
    return board;
  }

  it("lists the workspace's tags with their colors, and names those cards have", () => {
    const view = boardView(taggedBoard());

    expect(view.tags).toEqual([
      { name: "bug", color: "red" },
      { name: "UI", color: "blue" },
    ]);
    expect(view.columns[0]?.cards[0]).toMatchObject({
      title: "Write the docs",
      tags: ["bug", "UI"],
    });
    expect(view.columns[0]?.cards[1]).not.toHaveProperty("tags");
    expect(readyCards(taggedBoard()).canStart[0]).toMatchObject({ tags: ["bug", "UI"] });
  });

  it("gives a card's tags, empty for none", () => {
    expect(cardView(taggedBoard(), IDS.docs).tags).toEqual(["bug", "UI"]);
    expect(cardView(taggedBoard(), IDS.api).tags).toEqual([]);
  });
});

describe("cardDetail", () => {
  it("names who added a card and last changed it, people and agents", () => {
    const board = fixtureBoard();
    board.contributors = [
      { id: "ada", name: "Ada", kind: "person" },
      { id: "planner", name: "Planner", kind: "agent" },
    ];
    board.cards = board.cards.map((card) =>
      card.id === IDS.docs
        ? { ...card, createdBy: "ada", updatedBy: "planner", updatedAt: "2026-12-07T00:00:00.000Z" }
        : card,
    );

    expect(cardDetail(board, IDS.docs)).toMatchObject({
      title: "Write the docs",
      addedBy: "Ada",
      addedAt: "2026-12-06T00:00:00.000Z",
      changedBy: "Planner (agent)",
      changedAt: "2026-12-07T00:00:00.000Z",
    });
    expect(cardDetail(board, IDS.api)).toMatchObject({ addedBy: null, changedBy: null });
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

  it("gives the best first: high priority for little complexity, then unrated in board order", () => {
    const board = fixtureBoard();
    const levels: Record<string, { priorityId: string; complexityId: string }> = {
      [IDS.launch]: { priorityId: IDS.low, complexityId: IDS.large },
      [IDS.beta]: { priorityId: IDS.high, complexityId: IDS.small },
    };
    board.cards = board.cards.map((card) => ({ ...card, locked: false, ...levels[card.id] }));

    expect(readyCards(board).canStart.map(({ title }) => title)).toEqual([
      "Beta",
      "Launch",
      "Write the docs",
    ]);
  });
});

describe("passageWith", () => {
  const filler = "Some words that come first. ".repeat(10);

  it("shows the start when it has the word, or there is none", () => {
    expect(passageWith("Fix the  LOGIN\nerror.", ["login"])).toBe("Fix the LOGIN error.");
    expect(passageWith(`${filler}End.`, ["missing"])).toBe(descriptionStart(`${filler}End.`));
  });

  it("starts a little before where the first word shows, at a word", () => {
    const source = `${filler}Then the login error shows. ${filler}`;
    const passage = passageWith(source, ["error", "login"]);
    const shown = passage.slice(1, -1);

    expect(passage.startsWith("…") && passage.endsWith("…")).toBe(true);
    expect(source).toContain(` ${shown}`);
    expect(shown.indexOf("login")).toBeGreaterThanOrEqual(40);
    expect(shown.indexOf("login")).toBeLessThan(50);
  });
});

describe("foundCards", () => {
  function found(number: number, title: string): WorkspaceCard {
    return {
      id: `card-${number}`,
      number,
      boardId: IDS.board,
      columnId: IDS.todo,
      title,
      description: "",
      boardName: "Launch plan",
      columnName: "To do",
      category: "not_started",
      createdAt: "2026-12-19T10:00:00.000Z",
      updatedAt: "2026-12-19T10:00:00.000Z",
    };
  }

  it("names each card's board and column, and says when more were found than shown", () => {
    const cards = [found(3, "Login page"), found(2, "Login error")];

    expect(foundCards(cards, "login", 1)).toEqual({
      cards: [
        {
          id: "card-3",
          number: 3,
          title: "Login page",
          board: "Launch plan",
          boardId: IDS.board,
          column: "To do",
          category: "not_started",
          description: "",
        },
      ],
      more: true,
    });
    expect(foundCards(cards, "login", 2).more).toBe(false);
  });
});
