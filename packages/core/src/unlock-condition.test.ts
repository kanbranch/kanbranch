import { describe, expect, it } from "vitest";
import type { ColumnCategory } from "./column-category";
import {
  isConditionMet,
  MAX_GROUP_DEPTH,
  referencedCards,
  type UnlockCondition,
  type UnlockContext,
  unlockConditionSchema,
} from "./unlock-condition";

function boardWith(categories: Record<string, ColumnCategory>): UnlockContext {
  return {
    categoryOf(card) {
      const category = categories[card];
      if (category === undefined) {
        throw new Error(`Unknown card "${card}".`);
      }
      return category;
    },
  };
}

function done(card: string): UnlockCondition {
  return { type: "cardDone", card };
}

function nestedAll(groupLevels: number): unknown {
  let condition: unknown = done("a");
  for (let level = 0; level < groupLevels; level += 1) {
    condition = { type: "all", conditions: [condition] };
  }
  return condition;
}

function issueMessages(input: unknown): string[] {
  const result = unlockConditionSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("unlockConditionSchema", () => {
  it.each<[string, UnlockCondition]>([
    ["cardDone", done("a")],
    ["all", { type: "all", conditions: [done("a"), done("b")] }],
    ["empty all", { type: "all", conditions: [] }],
    ["any", { type: "any", conditions: [done("a")] }],
    ["atLeast", { type: "atLeast", count: 2, conditions: [done("a"), done("b"), done("c")] }],
    ["nested", { type: "any", conditions: [{ type: "all", conditions: [done("a")] }, done("b")] }],
  ])("accepts %s", (_, condition) => {
    expect(unlockConditionSchema.parse(condition)).toEqual(condition);
  });

  it.each<[string, unknown]>([
    ["an unknown type", { type: "cardStarted", card: "a" }],
    ["an unknown field", { type: "cardDone", card: "a", note: "x" }],
    ["an empty card id", { type: "cardDone", card: "" }],
    ["any without conditions", { type: "any", conditions: [] }],
    ["atLeast with count 0", { type: "atLeast", count: 0, conditions: [done("a")] }],
    ["atLeast with a fractional count", { type: "atLeast", count: 1.5, conditions: [done("a")] }],
    ["an invalid child", { type: "all", conditions: [{ type: "cardDone" }] }],
    ["a non-object", "cardDone"],
  ])("rejects %s", (_, input) => {
    expect(unlockConditionSchema.safeParse(input).success).toBe(false);
  });

  it("rejects atLeast asking for more conditions than it has", () => {
    const input = { type: "atLeast", count: 3, conditions: [done("a"), done("b")] };
    expect(issueMessages(input)).toEqual(["count cannot exceed the number of conditions."]);
  });

  it("accepts groups nested up to the limit", () => {
    expect(unlockConditionSchema.safeParse(nestedAll(MAX_GROUP_DEPTH)).success).toBe(true);
  });

  it("rejects groups nested past the limit with a clear message", () => {
    expect(issueMessages(nestedAll(MAX_GROUP_DEPTH + 1))).toEqual([
      `Groups can nest at most ${MAX_GROUP_DEPTH} levels deep.`,
    ]);
  });

  it("rejects absurdly deep input without walking all of it", () => {
    expect(unlockConditionSchema.safeParse(nestedAll(50_000)).success).toBe(false);
  });
});

describe("isConditionMet", () => {
  const board = boardWith({ a: "done", b: "done", c: "active", d: "not_started" });

  it("treats only the done category as done", () => {
    expect(isConditionMet(done("a"), board)).toBe(true);
    expect(isConditionMet(done("c"), board)).toBe(false);
    expect(isConditionMet(done("d"), board)).toBe(false);
  });

  it("all needs every child, and an empty all is met", () => {
    expect(isConditionMet({ type: "all", conditions: [done("a"), done("b")] }, board)).toBe(true);
    expect(isConditionMet({ type: "all", conditions: [done("a"), done("c")] }, board)).toBe(false);
    expect(isConditionMet({ type: "all", conditions: [] }, board)).toBe(true);
  });

  it("any needs one child", () => {
    expect(isConditionMet({ type: "any", conditions: [done("c"), done("a")] }, board)).toBe(true);
    expect(isConditionMet({ type: "any", conditions: [done("c"), done("d")] }, board)).toBe(false);
  });

  it("atLeast needs count children", () => {
    const children = [done("a"), done("c"), done("b"), done("d")];
    expect(isConditionMet({ type: "atLeast", count: 2, conditions: children }, board)).toBe(true);
    expect(isConditionMet({ type: "atLeast", count: 3, conditions: children }, board)).toBe(false);
  });

  it("evaluates nested groups", () => {
    const eitherPath: UnlockCondition = {
      type: "any",
      conditions: [
        { type: "all", conditions: [done("a"), done("c")] },
        { type: "all", conditions: [done("a"), done("b")] },
      ],
    };
    expect(isConditionMet(eitherPath, board)).toBe(true);
  });

  it("lets errors from the context propagate", () => {
    expect(() => isConditionMet(done("ghost"), board)).toThrow('Unknown card "ghost".');
  });
});

describe("referencedCards", () => {
  it("collects cards from every level, each once", () => {
    const condition: UnlockCondition = {
      type: "atLeast",
      count: 1,
      conditions: [done("a"), { type: "any", conditions: [done("b"), done("a")] }, done("c")],
    };
    expect([...referencedCards(condition)]).toEqual(["a", "c", "b"]);
  });

  it("is empty for an empty group", () => {
    expect(referencedCards({ type: "all", conditions: [] })).toEqual(new Set());
  });
});
