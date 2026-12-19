import type { BoardDetail, Card } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { cardOrder } from "./board-lanes";
import {
  CUSTOM_ORDER,
  droppedCard,
  type LaneSort,
  type LaneSorts,
  laneSortOf,
  laneSortsFromStorage,
  shownOrder,
  storedLaneSorts,
  withLaneSort,
} from "./lane-sorts";

/** The fixture with its To do cards made and last changed on these days of December 2026. */
function dated(): BoardDetail {
  const days: Record<string, [made: number, changed: number]> = {
    repo: [1, 6],
    docs: [3, 4],
    launch: [2, 2],
  };
  const board = fixtureBoard();
  const cards = board.cards.map((card) => {
    const [made, changed] = days[card.id] ?? [];
    return made === undefined
      ? card
      : {
          ...card,
          createdAt: `2026-12-0${made}T10:00:00.000Z`,
          updatedAt: `2026-12-0${changed}T10:00:00.000Z`,
        };
  });
  return { ...board, cards };
}

describe("shownOrder", () => {
  it("keeps the custom order of columns the viewer didn't sort", () => {
    const board = dated();
    expect(shownOrder(board, cardOrder(board), {})).toEqual(cardOrder(board));
  });

  it("sorts a column by when its cards were made or last changed, either way", () => {
    const board = dated();
    const sortedBy = (sorts: LaneSorts) => shownOrder(board, cardOrder(board), sorts).todo;

    expect(sortedBy({ todo: { key: "created", order: "asc" } })).toEqual([
      "repo",
      "launch",
      "docs",
    ]);
    expect(sortedBy({ todo: { key: "created", order: "desc" } })).toEqual([
      "docs",
      "launch",
      "repo",
    ]);
    expect(sortedBy({ todo: { key: "modified", order: "desc" } })).toEqual([
      "repo",
      "docs",
      "launch",
    ]);
  });

  it("keeps the custom order of cards made at the same time", () => {
    const board = fixtureBoard();
    const sorts: LaneSorts = { todo: { key: "created", order: "desc" } };
    expect(shownOrder(board, cardOrder(board), sorts)).toEqual(cardOrder(board));
  });
});

describe("shownOrder by levels", () => {
  /** To do: repo High and M, docs Urgent and no complexity, launch Low and XS. */
  function rated(): BoardDetail {
    const levels: Record<string, Pick<Card, "priorityId" | "complexityId">> = {
      repo: { priorityId: "high", complexityId: "m" },
      docs: { priorityId: "urgent", complexityId: null },
      launch: { priorityId: "low", complexityId: "xs" },
    };
    const board = fixtureBoard();
    return { ...board, cards: board.cards.map((card) => ({ ...card, ...levels[card.id] })) };
  }
  const sortedBy = (sort: LaneSort) => shownOrder(rated(), cardOrder(rated()), { todo: sort }).todo;

  it("sorts by priority or complexity, cards without one last either way", () => {
    expect(sortedBy({ key: "priority", order: "desc" })).toEqual(["docs", "repo", "launch"]);
    expect(sortedBy({ key: "complexity", order: "asc" })).toEqual(["launch", "repo", "docs"]);
    expect(sortedBy({ key: "complexity", order: "desc" })).toEqual(["repo", "launch", "docs"]);
  });

  it("sorts by both, the priority's share of its scale minus the complexity's", () => {
    // High and M: 3/4 - 3/5. Low and XS: 1/4 - 1/5. Docs has no complexity.
    expect(sortedBy({ key: "score", order: "desc" })).toEqual(["repo", "launch", "docs"]);
  });
});

describe("withLaneSort", () => {
  it("keeps a column's sort, and forgets it when it goes back to the custom order", () => {
    const sorted = withLaneSort({}, ["todo"], "todo", { key: "modified", order: "asc" });
    expect(laneSortOf(sorted, "todo")).toEqual({ key: "modified", order: "asc" });

    expect(withLaneSort(sorted, ["todo"], "todo", CUSTOM_ORDER)).toEqual({});
  });

  it("forgets the sorts of deleted columns", () => {
    const sorts: LaneSorts = { gone: { key: "created", order: "asc" } };
    expect(withLaneSort(sorts, ["todo"], "todo", { key: "created", order: "desc" })).toEqual({
      todo: { key: "created", order: "desc" },
    });
  });
});

describe("droppedCard", () => {
  const sorts: LaneSorts = { todo: { key: "created", order: "desc" } };

  it("moves a card from another column last in a sorted column's custom order", () => {
    const board = dated();
    const order = { ...cardOrder(board), done: [], todo: ["spec", "repo", "docs", "launch"] };

    expect(droppedCard(board, order, "spec", sorts)).toEqual({
      kind: "move",
      placement: { cardId: "spec", columnId: "todo", beforeId: undefined },
    });
  });

  it("rearranges a sorted column whose card is dropped elsewhere than its sort puts it", () => {
    const board = dated();
    const sorted = shownOrder(board, cardOrder(board), sorts);
    expect(sorted.todo).toEqual(["docs", "launch", "repo"]);

    expect(
      droppedCard(board, { ...sorted, todo: ["launch", "docs", "repo"] }, "launch", sorts),
    ).toEqual({ kind: "arrange", cardId: "launch", columnId: "todo" });
    expect(droppedCard(board, sorted, "launch", sorts)).toBeUndefined();
  });

  it("moves a card in a column in its custom order where it was dropped", () => {
    const board = dated();
    const order = { ...cardOrder(board), todo: ["repo", "docs"], doing: ["launch", "api"] };

    expect(droppedCard(board, order, "launch", sorts)).toEqual({
      kind: "move",
      placement: { cardId: "launch", columnId: "doing", beforeId: "api" },
    });
    expect(droppedCard(board, cardOrder(board), "api", {})).toBeUndefined();
  });
});

describe("lane sorts in storage", () => {
  it("reads back what it stored", () => {
    const sorts: LaneSorts = {
      todo: { key: "created", order: "asc" },
      done: { key: "modified", order: "desc" },
      archive: { key: "score", order: "asc" },
    };
    expect(laneSortsFromStorage(storedLaneSorts(sorts))).toEqual(sorts);
  });

  it("leaves out anything it doesn't know", () => {
    expect(laneSortsFromStorage(null)).toEqual({});
    expect(laneSortsFromStorage("not json")).toEqual({});
    expect(laneSortsFromStorage("[]")).toEqual({});
    expect(
      laneSortsFromStorage(
        JSON.stringify({ todo: "size-asc", doing: 3, done: "manual-desc", archive: "created-up" }),
      ),
    ).toEqual({});
  });
});
