import { MAX_GROUP_DEPTH } from "@kanbranch/core";
import { describe, expect, it } from "vitest";
import {
  canNestAt,
  cardCondition,
  draftOf,
  nextCardFor,
  type RuleGroup,
  removeAt,
  ruleProblems,
  updateAt,
  updateGroupAt,
  withType,
} from "./rule-draft";

const a = cardCondition("a");
const b = cardCondition("b");
const c = cardCondition("c");

/** all(a, any(b, c)) */
function nestedRule(): RuleGroup {
  return { type: "all", conditions: [a, { type: "any", conditions: [b, c] }] };
}

describe("draftOf", () => {
  it("spells out the default rule when the card has none", () => {
    expect(draftOf(null, ["a", "b"])).toEqual({ type: "all", conditions: [a, b] });
  });

  it("wraps a lone card condition in a group", () => {
    expect(draftOf(a, ["a"])).toEqual({ type: "all", conditions: [a] });
  });

  it("keeps a group as it is", () => {
    const rule = nestedRule();
    expect(draftOf(rule, ["a", "b", "c"])).toBe(rule);
  });
});

describe("updateAt and updateGroupAt", () => {
  it("replace a nested condition without touching the input", () => {
    const rule = nestedRule();
    const updated = updateAt(rule, [1, 0], () => cardCondition("d"));

    expect(updated).toEqual({
      type: "all",
      conditions: [a, { type: "any", conditions: [cardCondition("d"), c] }],
    });
    expect(rule).toEqual(nestedRule());
  });

  it("change a nested group", () => {
    const updated = updateGroupAt(nestedRule(), [1], (group) => withType(group, "atLeast"));

    expect(updated.conditions[1]).toEqual({ type: "atLeast", count: 1, conditions: [b, c] });
  });

  it("refuse paths that lead nowhere or through a card", () => {
    expect(() => updateAt(nestedRule(), [5], () => a)).toThrow(/leads nowhere/);
    expect(() => updateAt(nestedRule(), [0, 0], () => a)).toThrow(/card condition/);
    expect(() => updateGroupAt(nestedRule(), [0], (group) => group)).toThrow(/card condition/);
  });

  it("keep the root a group", () => {
    expect(() => updateAt(nestedRule(), [], () => a)).toThrow(/root/);
  });
});

describe("removeAt", () => {
  it("removes a nested condition", () => {
    expect(removeAt(nestedRule(), [1, 1])).toEqual({
      type: "all",
      conditions: [a, { type: "any", conditions: [b] }],
    });
  });

  it("refuses to remove the root", () => {
    expect(() => removeAt(nestedRule(), [])).toThrow(/root/);
  });
});

describe("withType", () => {
  it("starts an at-least group at one and keeps its count afterwards", () => {
    const atLeast = withType({ type: "any", conditions: [a, b] }, "atLeast");
    expect(atLeast).toEqual({ type: "atLeast", count: 1, conditions: [a, b] });

    const counted = { type: "atLeast", count: 2, conditions: [a, b] } as const;
    expect(withType({ ...counted, conditions: [a, b] }, "atLeast")).toMatchObject({ count: 2 });
    expect(withType({ ...counted, conditions: [a, b] }, "all")).toEqual({
      type: "all",
      conditions: [a, b],
    });
  });
});

describe("nextCardFor", () => {
  it("picks the first prerequisite the group does not list yet", () => {
    expect(nextCardFor({ type: "all", conditions: [a] }, ["a", "b", "c"])).toBe("b");
  });

  it("falls back to the first one when the group lists them all, and to none without any", () => {
    expect(nextCardFor({ type: "all", conditions: [a, b] }, ["a", "b"])).toBe("a");
    expect(nextCardFor({ type: "all", conditions: [] }, [])).toBeUndefined();
  });
});

describe("ruleProblems", () => {
  it("accepts a valid rule, and an empty root 'all of', which always unlocks", () => {
    expect(ruleProblems(nestedRule())).toEqual([]);
    expect(ruleProblems({ type: "all", conditions: [] })).toEqual([]);
  });

  it("asks for content in groups that need some", () => {
    expect(ruleProblems({ type: "any", conditions: [] })).toEqual([
      { path: [], message: "Add a card or a group." },
    ]);
    expect(ruleProblems({ type: "all", conditions: [a, { type: "all", conditions: [] }] })).toEqual(
      [{ path: [1], message: "Add a card or a group, or remove this group." }],
    );
  });

  it("checks at-least counts", () => {
    expect(ruleProblems({ type: "atLeast", count: 3, conditions: [a, b] })).toEqual([
      { path: [], message: "Needs 3, but only 2 listed." },
    ]);
    expect(ruleProblems({ type: "atLeast", count: Number.NaN, conditions: [a] })).toEqual([
      { path: [], message: "Enter a whole number, 1 or more." },
    ]);
  });
});

describe("canNestAt", () => {
  it("stops groups at core's nesting limit", () => {
    expect(canNestAt([])).toBe(true);
    expect(canNestAt(Array(MAX_GROUP_DEPTH - 2).fill(0))).toBe(true);
    expect(canNestAt(Array(MAX_GROUP_DEPTH - 1).fill(0))).toBe(false);
  });
});
