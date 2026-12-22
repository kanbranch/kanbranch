import type { BoardChange } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { actorText, changeDetails, changeHeadline, type HistoryLine } from "./history-text";

const plan = { id: "plan", number: 1, title: "Plan" };
const build = { id: "build", number: 2, title: "Build" };

/** A line as plain text, cards as #12 Title. */
function text(line: HistoryLine): string {
  return line
    .map((part) =>
      typeof part === "string"
        ? part
        : "name" in part
          ? part.name
          : `#${part.card.number} ${part.card.title}`,
    )
    .join("");
}

function headline(change: BoardChange): string {
  return text(changeHeadline(change));
}

function details(change: BoardChange): string[] {
  return changeDetails(change).map(text);
}

describe("actorText", () => {
  it("names people, marks agents and stands in for accounts that are gone", () => {
    expect(actorText({ id: "ada", name: "Ada", kind: "person" })).toBe("Ada");
    expect(actorText({ id: "bot", name: "Planner", kind: "agent" })).toBe("Planner (agent)");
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
    expect(headline({ kind: "boardLevelsChanged", scale: "priority", own: true })).toBe(
      "gave the board priority levels of its own",
    );
    expect(headline({ kind: "boardLevelsChanged", scale: "complexity", own: false })).toBe(
      "put the board back on the workspace's complexity levels",
    );
  });
});
