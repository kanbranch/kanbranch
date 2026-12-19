import { describe, expect, it } from "vitest";
import { cardRevision, matchesRevision } from "./card-revision";

const card = {
  title: "Write the spec",
  description: "Two pages.",
  unlockCondition: { type: "atLeast", count: 1, conditions: [{ type: "cardDone", card: "a" }] },
};

describe("cardRevision", () => {
  it("changes with the title, description or rule, and only with them", () => {
    const revision = cardRevision(card);

    expect(revision).toMatch(/^[0-9a-f]{16}$/);
    expect(cardRevision({ ...card, title: "Write the specs" })).not.toBe(revision);
    expect(cardRevision({ ...card, description: "Three pages." })).not.toBe(revision);
    expect(cardRevision({ ...card, unlockCondition: null })).not.toBe(revision);
    expect(cardRevision({ ...card, position: "a5", priorityId: "high" } as typeof card)).toBe(
      revision,
    );
  });

  it("is the same whatever order a rule's keys come in", () => {
    const reordered = {
      ...card,
      unlockCondition: { conditions: [{ card: "a", type: "cardDone" }], count: 1, type: "atLeast" },
    };

    expect(cardRevision(reordered)).toBe(cardRevision(card));
  });
});

describe("matchesRevision", () => {
  it("takes the revision quoted, bare, among others, or any with *", () => {
    expect(matchesRevision('"abc"', "abc")).toBe(true);
    expect(matchesRevision("abc", "abc")).toBe(true);
    expect(matchesRevision('"old", "abc"', "abc")).toBe(true);
    expect(matchesRevision("*", "abc")).toBe(true);
    expect(matchesRevision('"old"', "abc")).toBe(false);
    expect(matchesRevision('W/"abc"', "abc")).toBe(false);
  });
});
