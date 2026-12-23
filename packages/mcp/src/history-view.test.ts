import type { HistoryEntry } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { boardHistory } from "./history-view";

const design = { id: "design", number: 1, title: "Design" };

const edited: HistoryEntry = {
  id: "2",
  at: "2026-12-23T10:00:00.000Z",
  actor: { id: "bot", name: "Planner", kind: "agent" },
  change: {
    kind: "cardEdited",
    card: design,
    edits: { priority: { from: null, to: "High" }, title: { from: "Desing", to: "Design" } },
  },
  restorable: false,
};
const added: HistoryEntry = {
  id: "1",
  at: "2026-12-23T09:00:00.000Z",
  change: { kind: "cardAdded", card: design, column: "To do" },
  restorable: false,
};

describe("boardHistory", () => {
  it("words each change, with who made it and what an edit changed", () => {
    expect(boardHistory([edited, added], 2)).toEqual({
      changes: [
        {
          id: "2",
          at: edited.at,
          by: "Planner (agent)",
          change: "edited #1 Design",
          details: ["Title: Desing → Design", "Priority: none → High"],
        },
        { id: "1", at: added.at, by: "Someone", change: "added #1 Design to To do" },
      ],
      more: false,
    });
  });

  it("says when there are more than asked for", () => {
    const { changes, more } = boardHistory([edited, added], 1);

    expect(changes.map(({ id }) => id)).toEqual(["2"]);
    expect(more).toBe(true);
  });
});
