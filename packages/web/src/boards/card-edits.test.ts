import type { BoardDetail } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { cardOrder } from "./board-lanes";
import {
  cardChanges,
  dependentCount,
  isPendingCard,
  pendingCardId,
  withCardAdded,
  withCardChanged,
  withoutCard,
} from "./card-edits";

function cardOf(board: BoardDetail, cardId: string) {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (card === undefined) throw new Error(`No card ${cardId}.`);
  return card;
}

describe("cardChanges", () => {
  const docs = cardOf(fixtureBoard(), "docs");

  it("sends only what changed, with the title trimmed and the description as typed", () => {
    expect(cardChanges(docs, { title: " Write the guide ", description: "User guide." })).toEqual({
      title: "Write the guide",
    });
    expect(cardChanges(docs, { title: "Write the docs", description: " User guide.\n" })).toEqual({
      description: " User guide.\n",
    });
    expect(cardChanges(docs, { title: "Write the docs ", description: "User guide." })).toBe(
      undefined,
    );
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
});

describe("withCardChanged", () => {
  it("changes only the card's text", () => {
    const board = withCardChanged(fixtureBoard(), "docs", { title: "Write the guide" });

    expect(cardOf(board, "docs")).toMatchObject({
      title: "Write the guide",
      description: "User guide.",
    });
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
    expect(dependentCount(fixtureBoard(), "spec")).toBe(2);
    expect(dependentCount(fixtureBoard(), "launch")).toBe(0);
  });
});
