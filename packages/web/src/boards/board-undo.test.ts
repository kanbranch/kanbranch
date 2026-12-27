import type { BoardDetail, Card } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { cardOrder } from "./board-lanes";
import {
  addingStep,
  arrangingStep,
  arrangingTreeStep,
  type BoardTransition,
  deletingCardsStep,
  deletingStep,
  editingStep,
  expectedAfter,
  isUnchangedFor,
  linkingStep,
  movingCardsStep,
  movingStep,
  ownTreeAfter,
  ownTreeTransition,
  requestFor,
  restoringStep,
  sortingStep,
  type ViewerChoices,
  withCardRestored,
} from "./board-undo";
import { withCardEdited, withoutCard } from "./card-edits";
import { applyPlacement } from "./card-moves";
import { CUSTOM_ORDER } from "./lane-sorts";
import { EMPTY_OWN_TREE } from "./own-tree";
import { CUSTOM_ARRANGEMENT, LINKS_ORDER } from "./tree-arrangement";

const CHOICES: ViewerChoices = {
  laneSorts: {},
  treeArrangement: CUSTOM_ARRANGEMENT,
  ownTree: EMPTY_OWN_TREE,
};

function cardOf(board: BoardDetail, cardId: string): Card {
  const card = board.cards.find(({ id }) => id === cardId);
  if (card === undefined) throw new Error(`No card ${cardId}.`);
  return card;
}

function only(step: { transitions: readonly BoardTransition[] } | undefined): BoardTransition {
  const transition = step?.transitions[0];
  if (transition === undefined || step?.transitions.length !== 1) {
    throw new Error("Expected a step of one transition.");
  }
  return transition;
}

describe("moving", () => {
  const board = fixtureBoard();
  const placement = { cardId: "repo", columnId: "doing", beforeId: "api" };
  const moved = applyPlacement(board, placement);
  const transition = only(movingStep(board, placement));

  it("names the card and where it went", () => {
    expect(movingStep(board, placement)?.action).toBe(
      "moving #3 Set up the repository to In progress",
    );
    expect(movingStep(board, { ...placement, columnId: "todo" })?.action).toBe(
      "moving #3 Set up the repository",
    );
  });

  it("moves the card back where it was, and again where it went", () => {
    expect(requestFor(moved, transition, "undo")).toEqual({
      kind: "moveCard",
      placement: { cardId: "repo", columnId: "todo", beforeId: "docs" },
    });
    expect(requestFor(board, transition, "redo")).toEqual({
      kind: "moveCard",
      placement: { cardId: "repo", columnId: "doing", beforeId: "api" },
    });
  });

  it("puts the card last when the one it was before has left its column", () => {
    const docsMoved = applyPlacement(moved, {
      cardId: "docs",
      columnId: "done",
      beforeId: undefined,
    });
    expect(requestFor(docsMoved, transition, "undo")).toMatchObject({
      placement: { columnId: "todo", beforeId: undefined },
    });
  });

  it("is unchanged while the card stays in the column it went to", () => {
    expect(isUnchangedFor(moved, transition, "undo", CHOICES)).toBe(true);
    expect(isUnchangedFor(board, transition, "undo", CHOICES)).toBe(false);
    expect(isUnchangedFor(board, transition, "redo", CHOICES)).toBe(true);
    const movedOn = applyPlacement(moved, {
      cardId: "repo",
      columnId: "done",
      beforeId: undefined,
    });
    expect(isUnchangedFor(movedOn, transition, "undo", CHOICES)).toBe(false);
  });
});

describe("editing", () => {
  const board = fixtureBoard();
  const edit = { cardId: "docs", changes: { title: "Write the guide", priorityId: "high" } };
  const saved = {
    ...cardOf(board, "docs"),
    title: "Write the guide",
    priorityId: "high",
    revision: "new",
  };
  const edited = {
    ...withCardEdited(board, edit),
    cards: board.cards.map((card) => (card.id === "docs" ? saved : card)),
  };
  const transition = only(editingStep(board, edit, saved));

  it("keeps the fields the edit touched, as they were and as it left them", () => {
    expect(transition).toEqual({
      kind: "cardFields",
      cardId: "docs",
      before: { title: "Write the docs", priorityId: null },
      after: { title: "Write the guide", priorityId: "high" },
    });
    expect(editingStep(board, edit, saved)?.action).toBe("editing #4 Write the guide");
  });

  it("puts them back with the card's revision now, so nobody's later change is lost", () => {
    expect(requestFor(edited, transition, "undo")).toEqual({
      kind: "editCard",
      edit: {
        cardId: "docs",
        changes: { title: "Write the docs", priorityId: null },
        revision: "new",
      },
    });
  });

  it("sends no revision for fields it doesn't cover", () => {
    const levelOnly = only(
      editingStep(board, { cardId: "docs", changes: { priorityId: "high" } }, saved),
    );
    expect(requestFor(edited, levelOnly, "undo")).toMatchObject({ edit: { revision: undefined } });
  });

  it("brings the rule back with the prerequisites", () => {
    const relink = { cardId: "launch", changes: { prerequisiteIds: ["docs"] } };
    const launch = cardOf(board, "launch");
    expect(only(editingStep(board, relink, { ...launch, unlockCondition: null }))).toMatchObject({
      before: { prerequisiteIds: ["api", "docs"], unlockCondition: launch.unlockCondition },
      after: { prerequisiteIds: ["docs"], unlockCondition: null },
    });
  });

  it("is changed once someone else changes a field it covers", () => {
    expect(isUnchangedFor(edited, transition, "undo", CHOICES)).toBe(true);
    const renamed = withCardEdited(edited, { cardId: "docs", changes: { title: "Other" } });
    expect(isUnchangedFor(renamed, transition, "undo", CHOICES)).toBe(false);
    const described = withCardEdited(edited, { cardId: "docs", changes: { description: "New" } });
    expect(isUnchangedFor(described, transition, "undo", CHOICES)).toBe(true);
    expect(isUnchangedFor(withoutCard(edited, "docs"), transition, "undo", CHOICES)).toBe(false);
  });
});

describe("adding and deleting", () => {
  const board = fixtureBoard();
  const docs = cardOf(board, "docs");

  it("deletes an added card, and brings it back on redo", () => {
    const transition = only(addingStep(docs));
    expect(requestFor(board, transition, "undo")).toEqual({ kind: "deleteCard", cardId: "docs" });
    expect(requestFor(board, transition, "redo")).toMatchObject({
      kind: "restoreCard",
      card: docs,
    });
  });

  it("deletes a card restored from the history again", () => {
    const step = restoringStep(docs);
    expect(step.action).toBe("restoring #4 Write the docs");
    expect(requestFor(board, only(step), "undo")).toEqual({ kind: "deleteCard", cardId: "docs" });
  });

  it("restores a deleted card with its links, while it stays deleted", () => {
    const step = deletingStep(board, "docs");
    const transition = only(step);
    const deleted = withoutCard(board, "docs");
    expect(step?.action).toBe("deleting #4 Write the docs");
    expect(requestFor(deleted, transition, "undo")).toEqual({
      kind: "restoreCard",
      card: docs,
      links: [
        { prerequisiteId: "spec", dependentId: "docs" },
        { prerequisiteId: "docs", dependentId: "launch" },
      ],
    });
    expect(isUnchangedFor(deleted, transition, "undo", CHOICES)).toBe(true);
    expect(isUnchangedFor(board, transition, "undo", CHOICES)).toBe(false);
  });

  it("shows the card back in its place with the links whose cards are there", () => {
    const transition = only(deletingStep(board, "docs"));
    const deleted = withoutCard(withoutCard(board, "docs"), "spec");
    const request = requestFor(deleted, transition, "undo");
    if (request === undefined) {
      throw new Error("Expected a request.");
    }
    const restored = expectedAfter(deleted, request);
    expect(cardOrder(restored).todo).toEqual(["repo", "docs", "launch"]);
    expect(restored.dependencies).toContainEqual({ prerequisiteId: "docs", dependentId: "launch" });
    expect(restored.dependencies).not.toContainEqual({
      prerequisiteId: "spec",
      dependentId: "docs",
    });
  });

  it("puts a card whose column is gone where new cards go", () => {
    const deleted = withoutCard(board, "api");
    const api = cardOf(board, "api");
    const restored = withCardRestored(
      { ...deleted, columns: deleted.columns.filter(({ id }) => id !== "doing") },
      api,
      [],
    );
    expect(restored.cards.find(({ id }) => id === "api")?.columnId).toBe("todo");
    expect(withCardRestored(board, api, [])).toBe(board);
  });
});

describe("arranging", () => {
  const board = fixtureBoard();
  const arrangement = { columnId: "todo", cardIds: ["launch", "docs", "repo"] };
  const transition = only(arrangingStep(board, arrangement));

  it("puts the column back in its order, with cards added since after", () => {
    const withNew = {
      ...board,
      cards: [...board.cards, { ...cardOf(board, "repo"), id: "new", position: "a3" }],
    };
    expect(requestFor(withNew, transition, "undo")).toEqual({
      kind: "arrangeCards",
      arrangement: { columnId: "todo", cardIds: ["repo", "docs", "launch", "new"] },
    });
    expect(arrangingStep(board, arrangement).action).toBe("reordering To do");
  });

  it("is changed once someone reorders the column", () => {
    const arranged = expectedAfter(board, { kind: "arrangeCards", arrangement });
    expect(isUnchangedFor(arranged, transition, "undo", CHOICES)).toBe(true);
    expect(isUnchangedFor(board, transition, "undo", CHOICES)).toBe(false);
  });
});

describe("sorting", () => {
  it("is changed once the viewer sorts the column another way", () => {
    const byPriority = { key: "priority", order: "desc" } as const;
    const step = sortingStep(fixtureBoard(), "todo", CUSTOM_ORDER, byPriority);
    const transition = only(step);
    expect(step.action).toBe("sorting To do");
    expect(
      isUnchangedFor(fixtureBoard(), transition, "undo", {
        ...CHOICES,
        laneSorts: { todo: byPriority },
      }),
    ).toBe(true);
    expect(isUnchangedFor(fixtureBoard(), transition, "undo", CHOICES)).toBe(false);
    expect(isUnchangedFor(fixtureBoard(), transition, "redo", CHOICES)).toBe(true);
    expect(requestFor(fixtureBoard(), transition, "undo")).toBeUndefined();
  });
});

describe("arranging the tree", () => {
  it("is changed once the viewer arranges the tree another way", () => {
    const byLinks = { kind: "links", order: LINKS_ORDER } as const;
    const step = arrangingTreeStep(CUSTOM_ARRANGEMENT, byLinks);
    const transition = only(step);
    expect(step.action).toBe("showing the tree by links");
    const arranged = { ...CHOICES, treeArrangement: byLinks };
    expect(isUnchangedFor(fixtureBoard(), transition, "undo", arranged)).toBe(true);
    expect(isUnchangedFor(fixtureBoard(), transition, "undo", CHOICES)).toBe(false);
    expect(isUnchangedFor(fixtureBoard(), transition, "redo", CHOICES)).toBe(true);
    expect(requestFor(fixtureBoard(), transition, "undo")).toBeUndefined();
  });

  it("takes back changes to the groups, keeping the arrangement the tree is saved as since", () => {
    const group = { id: "g1", name: "Backend", x: 0, y: 0, width: 400, height: 200 };
    const added = { groups: [group], savedId: null };
    const change = { before: EMPTY_OWN_TREE, after: added };
    const transition = ownTreeTransition(change.before, change.after);
    const saved = { ...added, savedId: "saved" };
    const board = fixtureBoard();

    expect(isUnchangedFor(board, transition, "undo", { ...CHOICES, ownTree: saved })).toBe(true);
    expect(isUnchangedFor(board, transition, "undo", CHOICES)).toBe(false);
    expect(ownTreeAfter(saved, change, "undo")).toEqual({ groups: [], savedId: "saved" });
    const opening = { before: added, after: { groups: [], savedId: "other" } };
    expect(ownTreeAfter(opening.after, opening, "undo")).toEqual(added);
  });

  it("says how the cards are ordered, unless by links", () => {
    const byTag = { kind: "lanes", by: "tag", order: LINKS_ORDER } as const;
    const newestFirst = { ...byTag, order: { key: "created", order: "desc" } } as const;

    expect(arrangingTreeStep(byTag, newestFirst).action).toBe(
      "showing the tree in lanes by tag, ordered by creation date, descending",
    );
    expect(
      isUnchangedFor(fixtureBoard(), only(arrangingTreeStep(byTag, newestFirst)), "undo", {
        ...CHOICES,
        treeArrangement: byTag,
      }),
    ).toBe(false);
  });
});

describe("linking", () => {
  it("puts the card's prerequisites and rule back", () => {
    const board = fixtureBoard();
    const step = linkingStep(board, { prerequisiteId: "repo", dependentId: "docs" }, true);
    expect(step?.action).toBe("making #4 Write the docs require #3 Set up the repository");
    expect(only(step)).toEqual({
      kind: "cardFields",
      cardId: "docs",
      before: { prerequisiteIds: ["spec"], unlockCondition: null },
      after: { prerequisiteIds: ["spec", "repo"], unlockCondition: null },
    });
    const unlinking = linkingStep(board, { prerequisiteId: "api", dependentId: "launch" }, false);
    expect(unlinking?.action).toBe("making #5 Launch no longer require #2 Build the API");
    expect(only(unlinking)).toMatchObject({
      after: {
        prerequisiteIds: ["docs"],
        unlockCondition: { type: "any", conditions: [{ type: "cardDone", card: "docs" }] },
      },
    });
  });
});

describe("changes to several cards", () => {
  it("are one step, each from the board the ones before left", () => {
    const board = fixtureBoard();

    const deleting = deletingCardsStep(board, ["spec", "api"]);
    expect(deleting?.action).toBe("deleting 2 cards");
    expect(
      deleting?.transitions.map((each) => (each.kind === "cardPresence" ? each.links : [])),
    ).toEqual([
      board.dependencies.filter(({ prerequisiteId }) => prerequisiteId === "spec"),
      board.dependencies.filter(
        ({ prerequisiteId, dependentId }) =>
          prerequisiteId === "api" || (dependentId === "api" && prerequisiteId !== "spec"),
      ),
    ]);

    const moves = ["repo", "docs"].map((cardId) => ({
      cardId,
      columnId: "doing",
      beforeId: undefined,
    }));
    expect(movingCardsStep(board, moves)?.transitions).toHaveLength(2);
    expect(movingCardsStep(board, moves.slice(0, 1))?.action).toBe(
      movingStep(board, { cardId: "repo", columnId: "doing", beforeId: undefined })?.action,
    );
    expect(movingCardsStep(board, [])).toBeUndefined();
  });
});
