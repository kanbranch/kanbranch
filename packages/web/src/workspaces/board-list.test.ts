import type { BoardSummary } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { boardContentsText, filterBoards } from "./board-list";

function board(name: string, counts: Partial<BoardSummary> = {}): BoardSummary {
  return {
    id: name,
    workspaceId: "workspace",
    name,
    lockPolicy: "block",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    lastActivityAt: "2026-12-01T00:00:00.000Z",
    columnCount: 3,
    cardCount: 0,
    doneCardCount: 0,
    ...counts,
  };
}

describe("filterBoards", () => {
  const boards = [board("Launch plan"), board("Roadmap"), board("Hiring plan")];

  it("keeps every board for an empty or blank query", () => {
    expect(filterBoards(boards, "")).toBe(boards);
    expect(filterBoards(boards, "   ")).toBe(boards);
  });

  it("keeps the boards whose name holds the query, ignoring case and spaces, in order", () => {
    expect(filterBoards(boards, " PLAN ").map(({ name }) => name)).toEqual([
      "Launch plan",
      "Hiring plan",
    ]);
    expect(filterBoards(boards, "zz")).toEqual([]);
  });
});

describe("boardContentsText", () => {
  it("counts columns, cards and the done ones", () => {
    expect(boardContentsText(board("A", { cardCount: 3, doneCardCount: 1 }))).toBe(
      "3 columns · 3 cards · 1 done",
    );
  });

  it("says one column and one card in the singular", () => {
    expect(boardContentsText(board("A", { columnCount: 1, cardCount: 1, doneCardCount: 0 }))).toBe(
      "1 column · 1 card · 0 done",
    );
  });
});
