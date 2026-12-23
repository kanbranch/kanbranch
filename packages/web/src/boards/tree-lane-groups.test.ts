import type { BoardDetail } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { laneLabel, lanesOf, NO_LANE, SEVERAL_TAGS_LANE } from "./tree-lane-groups";

/** The fixture board with the tags and levels given to its cards, by card id. */
function boardWith(
  changes: Readonly<
    Record<string, { tagIds?: string[]; priorityId?: string; complexityId?: string }>
  >,
): BoardDetail {
  const board = fixtureBoard();
  return {
    ...board,
    tags: [
      { id: "api", name: "API", color: "yellow" },
      ...board.tags,
      { id: "web", name: "Web", color: "green" },
    ],
    cards: board.cards.map((card) => ({ ...card, ...changes[card.id] })),
  };
}

describe("lanesOf", () => {
  it("puts cards in their columns, or their columns' categories", () => {
    const board = fixtureBoard();

    expect(lanesOf(board, "column")).toEqual({
      order: ["todo", "doing", "done", "archive"],
      of: { spec: "done", api: "doing", repo: "todo", docs: "todo", launch: "todo" },
    });
    expect(lanesOf(board, "category")).toEqual({
      order: ["not_started", "active", "done"],
      of: {
        spec: "done",
        api: "active",
        repo: "not_started",
        docs: "not_started",
        launch: "not_started",
      },
    });
  });

  it("puts cards with the same tags together, and those whose tags no other has in one lane", () => {
    const board = boardWith({
      spec: { tagIds: ["ui", "api"] },
      api: { tagIds: ["api", "ui"] },
      repo: { tagIds: ["bug", "web"] },
      docs: { tagIds: ["web"] },
    });

    expect(lanesOf(board, "tag")).toEqual({
      order: ["api,ui", "web", SEVERAL_TAGS_LANE, NO_LANE],
      of: {
        spec: "api,ui",
        api: "api,ui",
        repo: SEVERAL_TAGS_LANE,
        docs: "web",
        launch: NO_LANE,
      },
    });
  });

  it("orders sets of tags as their names read", () => {
    const board = boardWith({
      spec: { tagIds: ["web"] },
      api: { tagIds: ["ui", "api"] },
      repo: { tagIds: ["api"] },
      docs: { tagIds: ["api", "ui"] },
      launch: { tagIds: ["bug"] },
    });

    expect(lanesOf(board, "tag").order).toEqual([
      "api",
      "api,ui",
      "bug",
      "web",
      SEVERAL_TAGS_LANE,
      NO_LANE,
    ]);
  });

  it("puts cards in the levels of a scale, lowest first, and those without one last", () => {
    const board = boardWith({
      spec: { priorityId: "high", complexityId: "xs" },
      api: { priorityId: "low" },
      repo: { priorityId: "gone" },
    });

    expect(lanesOf(board, "priority")).toEqual({
      order: ["low", "medium", "high", "urgent", NO_LANE],
      of: { spec: "high", api: "low", repo: NO_LANE, docs: NO_LANE, launch: NO_LANE },
    });
    expect(lanesOf(board, "complexity").of.spec).toBe("xs");
  });
});

describe("laneLabel", () => {
  const board = fixtureBoard();

  it("names a lane after its column or category, with its category", () => {
    expect(laneLabel(board, "column", "doing")).toEqual({
      name: "In progress",
      category: "active",
      dots: [],
    });
    expect(laneLabel(board, "category", "not_started")).toEqual({
      name: "Not started",
      category: "not_started",
      dots: [],
    });
  });

  it("names a lane after its tags or level, with their colors", () => {
    expect(laneLabel(board, "tag", "bug,ui")).toEqual({
      name: "bug, UI",
      dots: [
        { id: "bug", color: "red" },
        { id: "ui", color: "blue" },
      ],
    });
    expect(laneLabel(board, "tag", SEVERAL_TAGS_LANE)).toEqual({ name: "Several tags", dots: [] });
    expect(laneLabel(board, "tag", NO_LANE)).toEqual({ name: "No tags", dots: [] });
    expect(laneLabel(board, "priority", "high").name).toBe("High");
    expect(laneLabel(board, "complexity", NO_LANE)).toEqual({ name: "No complexity", dots: [] });
  });
});
