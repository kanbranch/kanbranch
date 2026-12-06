import { describe, expect, it } from "vitest";
import { type RuleTextContext, waitingOnText } from "./rule-text";
import type { UnlockCondition } from "./unlock-condition";

/** Cards named by their ids; `done` lists the finished ones. */
function contextWith(...done: string[]): RuleTextContext {
  return { isDone: (cardId) => done.includes(cardId), titleOf: (cardId) => cardId.toUpperCase() };
}

const card = (id: string): UnlockCondition => ({ type: "cardDone", card: id });

describe("waitingOnText", () => {
  it("is undefined once the rule is met", () => {
    expect(waitingOnText(card("a"), contextWith("a"))).toBeUndefined();
    expect(waitingOnText({ type: "all", conditions: [] }, contextWith())).toBeUndefined();
  });

  it("names only what an 'all of' group still needs", () => {
    const rule: UnlockCondition = { type: "all", conditions: [card("a"), card("b"), card("c")] };

    expect(waitingOnText(rule, contextWith())).toBe("A, B and C");
    expect(waitingOnText(rule, contextWith("b"))).toBe("A and C");
  });

  it("offers the choices of an 'any of' group", () => {
    const rule: UnlockCondition = { type: "any", conditions: [card("a"), card("b")] };
    expect(waitingOnText(rule, contextWith())).toBe("A or B");
  });

  it("counts what an 'at least' group still needs", () => {
    const rule: UnlockCondition = {
      type: "atLeast",
      count: 2,
      conditions: [card("a"), card("b"), card("c")],
    };

    expect(waitingOnText(rule, contextWith())).toBe("2 of A, B or C");
    expect(waitingOnText(rule, contextWith("a"))).toBe("B or C");
    expect(waitingOnText({ ...rule, count: 3 }, contextWith("a"))).toBe("B and C");
    expect(
      waitingOnText(
        { ...rule, count: 3, conditions: [...rule.conditions, card("d")] },
        contextWith("a"),
      ),
    ).toBe("2 more of B, C or D");
  });

  it("wraps nested groups that list several cards", () => {
    const rule: UnlockCondition = {
      type: "all",
      conditions: [card("a"), { type: "any", conditions: [card("b"), card("c")] }],
    };

    expect(waitingOnText(rule, contextWith())).toBe("A and (B or C)");
    expect(waitingOnText(rule, contextWith("a"))).toBe("B or C");
  });
});
