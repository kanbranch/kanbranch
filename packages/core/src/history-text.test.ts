import { describe, expect, it } from "vitest";
import type { BoardChange } from "./board-history";
import { actorText, changeDetails, changeHeadline, lineText } from "./history-text";

const plan = { id: "plan", number: 1, title: "Plan" };
const build = { id: "build", number: 2, title: "Build" };

function headline(change: BoardChange): string {
  return lineText(changeHeadline(change));
}

function details(change: BoardChange): string[] {
  return changeDetails(change).map(lineText);
}

describe("actorText", () => {
  it("names people, marks agents and stands in for accounts that are gone", () => {
    expect(actorText({ name: "Ada", kind: "person" })).toBe("Ada");
    expect(actorText({ name: "Planner", kind: "agent" })).toBe("Planner (agent)");
    expect(actorText(undefined)).toBe("Someone");
  });
});

describe("changeHeadline and changeDetails", () => {
  it("word changes to cards", () => {
    expect(headline({ kind: "cardAdded", card: plan, column: "To do" })).toBe(
      "added #1 Plan to To do",
    );
    expect(headline({ kind: "cardMoved", card: plan, from: "To do", to: "Done" })).toBe(
      "moved #1 Plan from To do to Done",
    );
    expect(headline({ kind: "cardDeleted", card: plan })).toBe("deleted #1 Plan");
    expect(headline({ kind: "cardRestored", card: plan, column: "To do" })).toBe(
      "restored #1 Plan to To do",
    );
    expect(details({ kind: "cardDeleted", card: plan })).toEqual([]);
  });

  it("list what an edit changed, a line each", () => {
    const change: BoardChange = {
      kind: "cardEdited",
      card: build,
      edits: {
        title: { from: "Bild", to: "Build" },
        description: { from: "", to: "Steps." },
        unlockCondition: { from: null, to: { type: "all", conditions: [] } },
        priority: { from: null, to: "High" },
        complexity: { from: "S", to: null },
        tags: { added: ["ui", "bug"], removed: ["docs"] },
        prerequisites: { added: [], removed: [plan] },
      },
    };

    expect(headline(change)).toBe("edited #2 Build");
    expect(details(change)).toEqual([
      "Title: Bild → Build",
      "Wrote the description",
      "Set a custom unlock rule",
      "Priority: none → High",
      "Complexity: S → none",
      "Tags: added ui, bug; removed docs",
      "Prerequisites: removed #1 Plan",
    ]);
    expect(changeDetails(change).at(-1)).toEqual(["Prerequisites: ", "removed ", { card: plan }]);
  });

  it("say a rename in the headline, and other changes in the details", () => {
    const renamed: BoardChange = {
      kind: "columnEdited",
      column: "Doing",
      name: { from: "In progress", to: "Doing" },
    };
    const recategorized: BoardChange = {
      ...renamed,
      category: { from: "active", to: "done" },
    };

    expect(headline(renamed)).toBe("renamed the column In progress to Doing");
    expect(details(renamed)).toEqual([]);
    expect(headline(recategorized)).toBe("changed the column Doing");
    expect(details(recategorized)).toEqual([
      "Name: In progress → Doing",
      "Category: In progress → Done",
    ]);
    expect(headline({ kind: "boardEdited", name: { from: "A", to: "B" } })).toBe(
      "renamed the board to B",
    );
    expect(details({ kind: "boardEdited", lockPolicy: { from: "block", to: "warn" } })).toEqual([
      "Moving locked cards: Block → Warn",
    ]);
  });

  it("word changes to columns and levels", () => {
    expect(headline({ kind: "columnAdded", column: "Review", category: "active" })).toBe(
      "added the column Review",
    );
    expect(details({ kind: "columnAdded", column: "Review", category: "active" })).toEqual([
      "Category: In progress",
    ]);
    expect(headline({ kind: "columnDeleted", column: "Review" })).toBe("deleted the column Review");
    expect(headline({ kind: "columnRestored", column: "Review" })).toBe(
      "restored the column Review",
    );
    expect(headline({ kind: "boardLevelsChanged", scale: "priority", own: true })).toBe(
      "gave the board priority levels of its own",
    );
    expect(headline({ kind: "boardLevelsChanged", scale: "complexity", own: false })).toBe(
      "put the board back on the workspace's complexity levels",
    );
  });

  it("word changes to levels and tags", () => {
    const scale = "priority";
    expect(headline({ kind: "levelAdded", scale, level: "Someday" })).toBe(
      "added the priority level Someday",
    );
    const renamed: BoardChange = {
      kind: "levelEdited",
      scale,
      level: "Later",
      name: { from: "Someday", to: "Later" },
    };
    expect(headline(renamed)).toBe("renamed the priority level Someday to Later");
    expect(details(renamed)).toEqual([]);
    const recolored: BoardChange = { ...renamed, color: { from: "gray", to: "blue" } };
    expect(headline(recolored)).toBe("changed the priority level Later");
    expect(details(recolored)).toEqual(["Name: Someday → Later", "Color: Gray → Blue"]);
    expect(headline({ kind: "levelMoved", scale, level: "Later", before: "High" })).toBe(
      "moved the priority level Later below High",
    );
    expect(headline({ kind: "levelMoved", scale, level: "Later", before: null })).toBe(
      "moved the priority level Later above the others",
    );

    const deleted = { kind: "levelDeleted", scale, level: "High", own: false } as const;
    const moved: BoardChange = { ...deleted, cardCount: 2, cardsMovedTo: "Urgent" };
    expect(headline(moved)).toBe("deleted the workspace's priority level High");
    expect(headline({ ...moved, own: true })).toBe("deleted the priority level High");
    expect(details(moved)).toEqual(["2 cards moved to Urgent"]);
    expect(details({ ...deleted, cardCount: 1, cardsMovedTo: null })).toEqual([
      "1 card left without a priority",
    ]);
    expect(details({ ...deleted, cardCount: 0, cardsMovedTo: null })).toEqual([]);

    const restored = { kind: "levelRestored", scale, level: "High" } as const;
    expect(headline({ ...restored, cardCount: 1 })).toBe("restored the priority level High");
    expect(details({ ...restored, cardCount: 1 })).toEqual(["1 card rated with it again"]);
    expect(details({ ...restored, cardCount: 0 })).toEqual([]);

    const untagged: BoardChange = { kind: "tagDeleted", tag: "ui", cardCount: 3 };
    expect(headline(untagged)).toBe("deleted the workspace's tag ui");
    expect(details(untagged)).toEqual(["Taken off 3 cards"]);
  });
});
