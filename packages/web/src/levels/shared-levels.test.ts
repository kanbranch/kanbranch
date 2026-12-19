import type { BoardDetail } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "@/boards/board-fixture";
import { lossOnSharing } from "./shared-levels";

/** The fixture board with priority levels of its own, rating its cards as `ratings` says. */
function boardWithOwnPriorities(ratings: Record<string, string>): BoardDetail {
  const board = fixtureBoard();
  board.scales.priority = {
    id: "own-priority",
    kind: "priority",
    boardId: board.id,
    levels: ["Trivial", "low", "Important", "Urgent"].map((name, index) => ({
      id: `own-${name.toLowerCase()}`,
      name,
      color: "gray",
      position: `a${index}`,
    })),
  };
  board.cards = board.cards.map((card) => ({ ...card, priorityId: ratings[card.id] ?? null }));
  return board;
}

describe("lossOnSharing", () => {
  const shared = fixtureBoard().scales.priority.levels;

  it("names the levels rating cards that the workspace's lack, whatever their case", () => {
    const board = boardWithOwnPriorities({
      spec: "own-important",
      api: "own-low",
      repo: "own-important",
      docs: "own-urgent",
    });

    expect(lossOnSharing(board, "priority", shared)).toEqual({
      levels: [board.scales.priority.levels[2]],
      cardCount: 2,
    });
  });

  it("loses nothing when every rated card's level has a match", () => {
    const board = boardWithOwnPriorities({ spec: "own-low", api: "own-urgent" });

    expect(lossOnSharing(board, "priority", shared)).toEqual({ levels: [], cardCount: 0 });
  });

  it("takes every level from cards when the workspace has none", () => {
    const board = boardWithOwnPriorities({ spec: "own-trivial", api: "own-low" });

    expect(lossOnSharing(board, "priority", [])).toEqual({
      levels: board.scales.priority.levels.slice(0, 2),
      cardCount: 2,
    });
  });
});
