import type { BoardDetail } from "@kanbranch/api-client";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { NO_TAG_CHANGES, withTagAdded, withTagRemoved } from "@/tags/tags";
import { fixtureBoard } from "./board-fixture";
import { cardOrder } from "./board-lanes";
import {
  cardChanges,
  cardDraftOf,
  cardEdit,
  cardLabel,
  cardNumberText,
  cardPlacement,
  columnForNewCard,
  dependentCount,
  isPendingCard,
  pendingCardId,
  shownColumnId,
  shownLevels,
  withCardAdded,
  withCardChanged,
  withCardEdited,
  withoutCard,
  withPrerequisiteAdded,
  withPrerequisiteRemoved,
} from "./card-edits";
import { ruleDraftOf } from "./rule-draft";

function cardOf(board: BoardDetail, cardId: string) {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (card === undefined) throw new Error(`No card ${cardId}.`);
  return card;
}

describe("columnForNewCard", () => {
  it("takes the chosen column while it is on the board, else the first not-started one", () => {
    const board = fixtureBoard();

    expect(columnForNewCard(board)?.id).toBe("todo");
    expect(columnForNewCard(board, "done")?.id).toBe("done");
    expect(columnForNewCard(board, "deleted")?.id).toBe("todo");
  });

  it("falls back to the first column, or nothing on a board without columns", () => {
    const board = fixtureBoard();
    const columns = board.columns.filter(({ category }) => category !== "not_started");

    expect(columnForNewCard({ ...board, columns })?.id).toBe("doing");
    expect(columnForNewCard({ ...board, columns: [] })).toBe(undefined);
  });

  it("passes over the columns the view hides, unless chosen or all hidden", () => {
    const board = fixtureBoard();

    expect(columnForNewCard(board, undefined, new Set(["todo"]))?.id).toBe("doing");
    expect(columnForNewCard(board, "todo", new Set(["todo"]))?.id).toBe("todo");
    const all = new Set(board.columns.map(({ id }) => id));
    expect(columnForNewCard(board, undefined, all)?.id).toBe("todo");
  });
});

describe("cardChanges", () => {
  const board = fixtureBoard();
  const docs = cardDraftOf(board, cardOf(board, "docs"));
  const launch = cardDraftOf(board, cardOf(board, "launch"));

  it("sends only what changed, with the title trimmed and the description as typed", () => {
    expect(cardChanges(docs, { ...docs, title: " Write the guide " })).toEqual({
      title: "Write the guide",
    });
    expect(cardChanges(docs, { ...docs, description: " User guide.\n" })).toEqual({
      description: " User guide.\n",
    });
    expect(cardChanges(docs, { ...docs, title: "Write the docs " })).toBe(undefined);
  });

  it("sends a changed rule, or null to go back to the default", () => {
    const rule = { type: "cardDone", card: "docs" } as const;

    expect(cardChanges(launch, { ...launch, rule: ruleDraftOf(rule, []) })).toEqual({
      unlockCondition: { type: "all", conditions: [rule] },
    });
    expect(cardChanges(launch, { ...launch, rule: { ...launch.rule, custom: false } })).toEqual({
      unlockCondition: null,
    });
  });

  it("sends a level the form changed, or null for none", () => {
    const rated = cardDraftOf(board, { ...cardOf(board, "docs"), complexityId: "s" });

    expect(rated.levels).toEqual({ priority: null, complexity: "s" });
    expect(
      cardChanges(rated, { ...rated, levels: { priority: "high", complexity: null } }),
    ).toEqual({ priorityId: "high", complexityId: null });
    expect(cardChanges(rated, { ...rated, levels: { ...rated.levels } })).toBe(undefined);
  });

  it("leaves out a rule that was not changed", () => {
    const sameRule = cardDraftOf(board, cardOf(board, "launch")).rule;

    expect(cardChanges(launch, { ...launch, rule: sameRule })).toBe(undefined);
  });
});

describe("cardEdit", () => {
  const board = fixtureBoard();
  const launch = cardDraftOf(board, cardOf(board, "launch"));

  it("sends every prerequisite the card keeps, leaving the rule to the API when one only goes", () => {
    expect(cardEdit(board, "launch", launch, withPrerequisiteRemoved(launch, "docs"))).toEqual({
      cardId: "launch",
      changes: { prerequisiteIds: ["api"] },
    });
  });

  it("sends a rule edited along with the prerequisites", () => {
    const draft = withPrerequisiteAdded(withPrerequisiteRemoved(launch, "docs"), "repo");
    const rule = { type: "cardDone", card: "repo" } as const;

    expect(cardEdit(board, "launch", launch, { ...draft, rule: ruleDraftOf(rule, []) })).toEqual({
      cardId: "launch",
      changes: {
        unlockCondition: { type: "all", conditions: [rule] },
        prerequisiteIds: ["api", "repo"],
      },
    });
  });

  it("sends the rule when a prerequisite is removed and added back, as it lost its place", () => {
    const draft = withPrerequisiteAdded(withPrerequisiteRemoved(launch, "docs"), "docs");

    expect(cardEdit(board, "launch", launch, draft)).toEqual({
      cardId: "launch",
      changes: {
        unlockCondition: { type: "any", conditions: [{ type: "cardDone", card: "api" }] },
      },
    });
  });

  it("has nothing to do for a form left as it opened", () => {
    expect(cardEdit(board, "launch", launch, launch)).toBe(undefined);
  });

  it("sends the revision it was read at with text and rule changes only", () => {
    const retitled = { ...launch, title: "Go live" };
    const rated = { ...launch, levels: { ...launch.levels, priority: "high" } };
    const unlinked = withPrerequisiteRemoved(launch, "docs");

    expect(cardEdit(board, "launch", launch, retitled, "seen")).toHaveProperty("revision", "seen");
    expect(cardEdit(board, "launch", launch, rated, "seen")).not.toHaveProperty("revision");
    expect(cardEdit(board, "launch", launch, unlinked, "seen")).not.toHaveProperty("revision");
  });

  it("sends the card's tags once they change, without the revision", () => {
    const tagged = { ...launch, tags: withTagAdded(NO_TAG_CHANGES, "ui") };

    expect(cardEdit(board, "launch", launch, tagged, "seen")).toEqual({
      cardId: "launch",
      changes: { tagIds: ["ui"] },
    });
  });

  it("keeps tags others gave the card meanwhile, and sends nothing when the tags end as they are", () => {
    const taggedMeanwhile: BoardDetail = {
      ...board,
      cards: board.cards.map((card) =>
        card.id === "launch" ? { ...card, tagIds: ["bug"] } : card,
      ),
    };
    const added = { ...launch, tags: withTagAdded(NO_TAG_CHANGES, "ui") };
    const undone = { ...launch, tags: withTagRemoved(withTagAdded(NO_TAG_CHANGES, "bug"), "ui") };

    expect(cardEdit(taggedMeanwhile, "launch", launch, added)?.changes).toEqual({
      tagIds: ["bug", "ui"],
    });
    expect(cardEdit(taggedMeanwhile, "launch", launch, undone)).toBe(undefined);
  });
});

describe("shownLevels", () => {
  const board = fixtureBoard();
  const opened = cardDraftOf(board, cardOf(board, "spec"));

  it("shows the card's levels as they are now, where the form didn't change them", () => {
    const now = { ...cardOf(board, "spec"), priorityId: "high", complexityId: null };

    expect(shownLevels(opened, opened, now)).toEqual({ priority: "high", complexity: null });
  });

  it("shows a level chosen here over the card's", () => {
    const draft = { ...opened, levels: { priority: "low", complexity: "xs" } };
    const now = { ...cardOf(board, "spec"), priorityId: "high" };

    expect(shownLevels(opened, draft, now)).toEqual({ priority: "low", complexity: "xs" });
  });
});

describe("cardPlacement", () => {
  const board = fixtureBoard();
  const card = cardOf(board, "docs");
  const opened = cardDraftOf(board, card);

  it("moves the card last into the column chosen in the form", () => {
    const draft = { ...opened, columnId: "doing" };

    expect(shownColumnId(board, opened, draft, card)).toBe("doing");
    expect(cardPlacement(board, card, opened, draft)).toEqual({
      cardId: "docs",
      columnId: "doing",
      beforeId: undefined,
    });
  });

  it("shows where others moved the card meanwhile, and leaves it there, unless the form chose", () => {
    const movedOn = { ...card, columnId: "done" };

    expect(shownColumnId(board, opened, opened, movedOn)).toBe("done");
    expect(cardPlacement(board, movedOn, opened, opened)).toBeUndefined();
  });

  it("leaves the card where it is when the column chosen is gone or already holds it", () => {
    const gone = { ...opened, columnId: "deleted" };
    const there = { ...opened, columnId: "doing" };

    expect(shownColumnId(board, opened, gone, card)).toBe("todo");
    expect(cardPlacement(board, card, opened, gone)).toBeUndefined();
    expect(cardPlacement(board, { ...card, columnId: "doing" }, opened, there)).toBeUndefined();
  });
});

describe("withCardEdited", () => {
  it("links, unlinks and changes the card, then recomputes its lock", () => {
    const board = withCardEdited(fixtureBoard(), {
      cardId: "launch",
      changes: { title: "Go live", unlockCondition: null, prerequisiteIds: ["spec"] },
    });

    expect(board.dependencies.filter(({ dependentId }) => dependentId === "launch")).toEqual([
      { prerequisiteId: "spec", dependentId: "launch" },
    ]);
    expect(cardOf(board, "launch")).toMatchObject({ title: "Go live", locked: false });
  });
});

describe("withCardAdded", () => {
  it("adds an unlocked stand-in last in its column", () => {
    const board = withCardAdded(fixtureBoard(), { columnId: "todo", title: " Ship it " });
    const id = pendingCardId("todo");

    expect(cardOrder(board).todo).toEqual(["repo", "docs", "launch", id]);
    expect(cardOf(board, id)).toMatchObject({ title: "Ship it", locked: false, description: "" });
    expect(isPendingCard(id)).toBe(true);
    expect(isPendingCard("docs")).toBe(false);
  });

  it("gives the stand-in the tags it was made with that the board has", () => {
    const board = withCardAdded(fixtureBoard(), {
      columnId: "todo",
      title: "Fix it",
      tagIds: ["bug", "gone"],
    });

    expect(cardOf(board, pendingCardId("todo")).tagIds).toEqual(["bug"]);
  });
});

describe("cardNumberText", () => {
  it("names a card by its number, except a stand-in, which has none yet", () => {
    const board = withCardAdded(fixtureBoard(), { columnId: "todo", title: "Ship it" });

    expect(cardNumberText(cardOf(board, "docs"))).toBe("#4");
    expect(cardNumberText(cardOf(board, pendingCardId("todo")))).toBeUndefined();
  });

  it("labels a card with its number and title, or its title alone while it has no number", () => {
    const board = withCardAdded(fixtureBoard(), { columnId: "todo", title: "Ship it" });

    expect(cardLabel(cardOf(board, "docs"))).toBe("#4 Write the docs");
    expect(cardLabel(cardOf(board, pendingCardId("todo")))).toBe("Ship it");
  });
});

describe("withCardChanged", () => {
  it("changes the card's text", () => {
    const board = withCardChanged(fixtureBoard(), "docs", { title: "Write the guide" });

    expect(cardOf(board, "docs")).toMatchObject({
      title: "Write the guide",
      description: "User guide.",
    });
  });

  it("marks the card changed now, as the API does", () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-20T09:00:00.000Z") });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const board = withCardChanged(fixtureBoard(), "docs", { title: "Write the guide" });

    expect(cardOf(board, "docs").updatedAt).toBe("2026-12-20T09:00:00.000Z");
    expect(cardOf(board, "repo").updatedAt).toBe(fixtureBoard().updatedAt);
  });

  it("sets the rule and recomputes the card's lock", () => {
    const rule = { type: "cardDone", card: "spec" } as const;
    const board = withCardChanged(fixtureBoard(), "api", { unlockCondition: rule });

    expect(cardOf(board, "api")).toMatchObject({ unlockCondition: rule, locked: false });
  });

  it("goes back to the default rule with null", () => {
    const board = withCardChanged(fixtureBoard(), "launch", { unlockCondition: null });

    expect(cardOf(board, "launch")).toMatchObject({ unlockCondition: null, locked: true });
  });

  it("refuses a card that is not on the board", () => {
    expect(() => withCardChanged(fixtureBoard(), "nowhere", { title: "x" })).toThrow(
      /not on board/,
    );
  });
});

describe("withoutCard", () => {
  it("drops the card's dependencies and recomputes locks", () => {
    // "api" waits on "spec" (done) and "repo" (to do) by the default rule.
    const board = withoutCard(fixtureBoard(), "repo");

    expect(board.cards.map(({ id }) => id)).not.toContain("repo");
    expect(board.dependencies).not.toContainEqual({ prerequisiteId: "repo", dependentId: "api" });
    expect(cardOf(board, "api").locked).toBe(false);
  });

  it("takes the card out of the rules that named it", () => {
    const board = withoutCard(fixtureBoard(), "docs");

    expect(cardOf(board, "launch").unlockCondition).toEqual({
      type: "any",
      conditions: [{ type: "cardDone", card: "api" }],
    });
  });
});

describe("dependentCount", () => {
  it("counts the cards that require a card", () => {
    expect(dependentCount(fixtureBoard(), ["spec"])).toBe(2);
    expect(dependentCount(fixtureBoard(), ["launch"])).toBe(0);
    expect(dependentCount(fixtureBoard(), ["docs", "api"])).toBe(1);
    expect(dependentCount(fixtureBoard(), ["docs", "api", "launch"])).toBe(0);
  });
});
