import type { UnlockCondition } from "@kanbranch/api-client";
import { MAX_GROUP_DEPTH } from "@kanbranch/core";
import { describe, expect, it } from "vitest";
import {
  canNestAt,
  type DraftCondition,
  type DraftGroup,
  draftOf,
  focusAfterRemoving,
  leftOutOf,
  newCardCondition,
  nextCardFor,
  type RulePath,
  removeAt,
  ruleDraftOf,
  ruleDraftProblems,
  ruleOf,
  ruleProblems,
  updateAt,
  updateGroupAt,
  withoutPrerequisite,
  withPrerequisite,
  withType,
} from "./rule-draft";

const a: UnlockCondition = { type: "cardDone", card: "a" };
const b: UnlockCondition = { type: "cardDone", card: "b" };
const c: UnlockCondition = { type: "cardDone", card: "c" };

/** all(a, any(b, c)) */
const NESTED: UnlockCondition = {
  type: "all",
  conditions: [a, { type: "any", conditions: [b, c] }],
};

/** A draft of `rule`, a group. */
function draft(rule: UnlockCondition): DraftGroup {
  return draftOf(rule, []);
}

function keyAt(root: DraftGroup, path: RulePath): string {
  let condition: DraftCondition = root;
  for (const index of path) {
    const child: DraftCondition | undefined =
      condition.type === "cardDone" ? undefined : condition.conditions[index];
    if (child === undefined) {
      throw new Error(`No condition at ${path.join(".")}.`);
    }
    condition = child;
  }
  return condition.key;
}

function allKeys(condition: DraftCondition): string[] {
  return condition.type === "cardDone"
    ? [condition.key]
    : [condition.key, ...condition.conditions.flatMap(allKeys)];
}

describe("draftOf and ruleOf", () => {
  it("spell out the default rule when the card has none", () => {
    expect(ruleOf(draftOf(null, ["a", "b"]))).toEqual({ type: "all", conditions: [a, b] });
  });

  it("wrap a lone card condition in a group", () => {
    expect(ruleOf(draftOf(a, ["a"]))).toEqual({ type: "all", conditions: [a] });
  });

  it("keep a group as it is, giving every condition its own key", () => {
    const nested = draft(NESTED);

    expect(ruleOf(nested)).toEqual(NESTED);
    expect(new Set(allKeys(nested)).size).toBe(5);
  });
});

describe("updateAt and updateGroupAt", () => {
  it("replace a nested condition, leaving the others and the input as they were", () => {
    const rule = draft(NESTED);
    const updated = updateAt(rule, [1, 0], () => newCardCondition("d"));

    expect(ruleOf(updated)).toEqual({
      type: "all",
      conditions: [a, { type: "any", conditions: [{ type: "cardDone", card: "d" }, c] }],
    });
    expect(updated.key).toBe(rule.key);
    expect(updated.conditions[0]).toBe(rule.conditions[0]);
    expect(ruleOf(rule)).toEqual(NESTED);
  });

  it("change a nested group", () => {
    const rule = draft(NESTED);
    const updated = updateGroupAt(rule, [1], (group) => withType(group, "atLeast"));

    expect(ruleOf(updated)).toEqual({
      type: "all",
      conditions: [a, { type: "atLeast", count: 1, conditions: [b, c] }],
    });
    expect(keyAt(updated, [1])).toBe(keyAt(rule, [1]));
  });

  it("refuse paths that lead nowhere or through a card", () => {
    const rule = draft(NESTED);
    const card = newCardCondition("a");

    expect(() => updateAt(rule, [5], () => card)).toThrow(/leads nowhere/);
    expect(() => updateAt(rule, [0, 0], () => card)).toThrow(/card condition/);
    expect(() => updateGroupAt(rule, [0], (group) => group)).toThrow(/card condition/);
  });

  it("keep the root a group", () => {
    expect(() => updateAt(draft(NESTED), [], () => newCardCondition("a"))).toThrow(/root/);
  });
});

describe("removeAt", () => {
  it("removes a nested condition", () => {
    expect(ruleOf(removeAt(draft(NESTED), [1, 1]))).toEqual({
      type: "all",
      conditions: [a, { type: "any", conditions: [b] }],
    });
  });

  it("refuses to remove the root, or what is not there", () => {
    expect(() => removeAt(draft(NESTED), [])).toThrow(/root/);
    expect(() => removeAt(draft(NESTED), [1, 2])).toThrow(/leads nowhere/);
  });
});

describe("focusAfterRemoving", () => {
  it("picks the Remove button of the condition after, else of the one before", () => {
    const rule = draft(NESTED);

    expect(focusAfterRemoving(rule, [1, 0])).toEqual({
      control: "remove",
      key: keyAt(rule, [1, 1]),
    });
    expect(focusAfterRemoving(rule, [1, 1])).toEqual({
      control: "remove",
      key: keyAt(rule, [1, 0]),
    });
    expect(focusAfterRemoving(rule, [1])).toEqual({ control: "remove", key: keyAt(rule, [0]) });
  });

  it("falls back to the group's button to add a card once it is empty", () => {
    const rule = draft({ type: "all", conditions: [{ type: "any", conditions: [a] }] });

    expect(focusAfterRemoving(rule, [0, 0])).toEqual({
      control: "addCard",
      key: keyAt(rule, [0]),
    });
    expect(focusAfterRemoving(rule, [0])).toEqual({ control: "addCard", key: rule.key });
  });

  it("refuses the root, or what is not there", () => {
    expect(() => focusAfterRemoving(draft(NESTED), [])).toThrow(/root/);
    expect(() => focusAfterRemoving(draft(NESTED), [2])).toThrow(/leads nowhere/);
  });
});

describe("withType", () => {
  it("keeps the key and children, starting an at-least group at one", () => {
    const group = draft({ type: "any", conditions: [a, b] });
    const atLeast = withType(group, "atLeast");

    expect(atLeast).toMatchObject({ key: group.key, type: "atLeast", count: 1 });
    expect(atLeast.conditions).toBe(group.conditions);
  });

  it("keeps an at-least count, and drops it for other types", () => {
    const counted = draft({ type: "atLeast", count: 2, conditions: [a, b] });

    expect(withType(counted, "atLeast")).toMatchObject({ count: 2 });
    expect(ruleOf(withType(counted, "all"))).toEqual({ type: "all", conditions: [a, b] });
  });
});

describe("nextCardFor", () => {
  it("picks the first prerequisite the group does not list yet", () => {
    expect(nextCardFor(draft({ type: "all", conditions: [a] }), ["a", "b", "c"])).toBe("b");
  });

  it("falls back to the first one when the group lists them all, and to none without any", () => {
    expect(nextCardFor(draft({ type: "all", conditions: [a, b] }), ["a", "b"])).toBe("a");
    expect(nextCardFor(draft({ type: "all", conditions: [] }), [])).toBeUndefined();
  });
});

describe("ruleProblems", () => {
  it("accepts a valid rule, and an empty root 'all of', which always unlocks", () => {
    expect(ruleProblems(draft(NESTED))).toEqual([]);
    expect(ruleProblems(draft({ type: "all", conditions: [] }))).toEqual([]);
  });

  it("asks for content in groups that need some", () => {
    expect(ruleProblems(draft({ type: "any", conditions: [] }))).toEqual([
      { path: [], message: "Add a card or a group." },
    ]);
    expect(
      ruleProblems(draft({ type: "all", conditions: [a, { type: "all", conditions: [] }] })),
    ).toEqual([{ path: [1], message: "Add a card or a group, or remove this group." }]);
  });

  it("checks at-least counts", () => {
    expect(ruleProblems(draft({ type: "atLeast", count: 3, conditions: [a, b] }))).toEqual([
      { path: [], message: "Needs 3, but only 2 listed." },
    ]);
    expect(ruleProblems(draft({ type: "atLeast", count: Number.NaN, conditions: [a] }))).toEqual([
      { path: [], message: "Enter a whole number, 1 or more." },
    ]);
  });
});

describe("ruleDraftProblems", () => {
  /** all(a, all()): the API takes it, but the editor asks for content in the inner group. */
  const saved = ruleDraftOf({ type: "all", conditions: [a, { type: "all", conditions: [] }] }, []);

  it("lets a rule stay as it was saved, and go back to the default", () => {
    expect(ruleDraftProblems(saved, saved)).toEqual([]);
    expect(ruleDraftProblems(saved, { ...saved, custom: false })).toEqual([]);
  });

  it("checks a rule once it changes", () => {
    const changed = { ...saved, group: withType(saved.group, "any") };

    expect(ruleDraftProblems(saved, changed)).toMatchObject([{ path: [1] }]);
  });
});

describe("canNestAt", () => {
  it("stops groups at core's nesting limit", () => {
    expect(canNestAt([])).toBe(true);
    expect(canNestAt(Array(MAX_GROUP_DEPTH - 2).fill(0))).toBe(true);
    expect(canNestAt(Array(MAX_GROUP_DEPTH - 1).fill(0))).toBe(false);
  });
});

describe("withPrerequisite", () => {
  it("joins the custom rule kept behind the default one", () => {
    const added = withPrerequisite(ruleDraftOf(null, ["a"]), "b");

    expect(added.custom).toBe(false);
    expect(ruleOf(added.group)).toEqual({ type: "all", conditions: [a, b] });
  });

  it("leaves a chosen custom rule alone, which counts only the cards it names", () => {
    const custom = ruleDraftOf(NESTED, []);

    expect(withPrerequisite(custom, "d")).toBe(custom);
  });
});

describe("withoutPrerequisite", () => {
  it("takes the card out of the rule with the groups it empties", () => {
    const rule = withoutPrerequisite(withoutPrerequisite(ruleDraftOf(NESTED, []), "b"), "c");

    expect(rule.custom).toBe(true);
    expect(ruleOf(rule.group)).toEqual({ type: "all", conditions: [a] });
  });

  it("asks for no more cards than are left", () => {
    const rule = ruleDraftOf({ type: "atLeast", count: 2, conditions: [a, b] }, []);

    expect(ruleOf(withoutPrerequisite(rule, "a").group)).toEqual({
      type: "atLeast",
      count: 1,
      conditions: [b],
    });
  });

  it("keeps a rule that doesn't name the card, keys included", () => {
    const rule = ruleDraftOf(NESTED, []);

    expect(withoutPrerequisite(rule, "d")).toBe(rule);
  });
});

describe("leftOutOf", () => {
  it("lists the prerequisites a custom rule doesn't name", () => {
    expect(leftOutOf(ruleDraftOf(NESTED, []), ["a", "b", "c", "d"])).toEqual(new Set(["d"]));
  });

  it("is empty for the default rule, which counts them all", () => {
    expect(leftOutOf(ruleDraftOf(null, []), ["a"])).toEqual(new Set());
  });
});
