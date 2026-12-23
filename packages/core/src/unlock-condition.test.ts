import { describe, expect, it } from "vitest";
import type { ColumnCategory } from "./column-category";
import {
  blockingCards,
  createUnlockConditionShape,
  isConditionMet,
  MAX_GROUP_DEPTH,
  mapCards,
  referencedCards,
  removeCard,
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

describe("blockingCards", () => {
  const board = boardWith({ a: "done", b: "done", c: "active", d: "not_started" });

  function blocking(condition: UnlockCondition): string[] {
    return [...blockingCards(condition, board)];
  }

  it("finds the cards that are not done, each once", () => {
    expect(blocking({ type: "all", conditions: [done("a"), done("d"), done("c")] })).toEqual([
      "d",
      "c",
    ]);
    expect(
      blocking({
        type: "all",
        conditions: [done("c"), { type: "any", conditions: [done("c"), done("d")] }],
      }),
    ).toEqual(["c", "d"]);
  });

  it("leaves out the groups that are met", () => {
    expect(
      blocking({
        type: "all",
        conditions: [
          { type: "any", conditions: [done("a"), done("c")] },
          { type: "atLeast", count: 2, conditions: [done("b"), done("d")] },
        ],
      }),
    ).toEqual(["d"]);
  });

  it("finds none when the rule is met", () => {
    expect(blocking({ type: "any", conditions: [done("a"), done("c")] })).toEqual([]);
    expect(blocking({ type: "all", conditions: [] })).toEqual([]);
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

describe("mapCards", () => {
  it("replaces the cards of every nested condition, and nothing else", () => {
    const rule: UnlockCondition = {
      type: "atLeast",
      count: 1,
      conditions: [
        { type: "cardDone", card: "a" },
        { type: "all", conditions: [{ type: "cardDone", card: "b" }] },
      ],
    };

    expect(mapCards(rule, (card) => `#${card}`)).toEqual({
      type: "atLeast",
      count: 1,
      conditions: [
        { type: "cardDone", card: "#a" },
        { type: "all", conditions: [{ type: "cardDone", card: "#b" }] },
      ],
    });
  });
});

describe("removeCard", () => {
  const all = (...conditions: UnlockCondition[]): UnlockCondition => ({ type: "all", conditions });
  const any = (...conditions: UnlockCondition[]): UnlockCondition => ({ type: "any", conditions });
  const atLeast = (count: number, ...conditions: UnlockCondition[]): UnlockCondition => ({
    type: "atLeast",
    count,
    conditions,
  });

  it.each<[string, UnlockCondition, UnlockCondition]>([
    ["a leaf from all", all(done("a"), done("b")), all(done("b"))],
    ["an alternative from any", any(done("a"), done("b")), any(done("b"))],
    ["an option from atLeast", atLeast(1, done("a"), done("b")), atLeast(1, done("b"))],
    ["every occurrence", any(done("a"), all(done("a"), done("b"))), any(all(done("b")))],
    ["a group left empty", all(done("x"), any(done("a"))), all(done("x"))],
    [
      "an emptied group inside any, instead of making any always met",
      any(done("x"), all(done("a"))),
      any(done("x")),
    ],
    ["atLeast down to what it still has", atLeast(2, done("a"), done("b")), atLeast(1, done("b"))],
    ["the whole rule, leaving an empty all", any(done("a"), all(done("a"))), all()],
    ["a rule that was only the card", done("a"), all()],
  ])("removes %s", (_, condition, expected) => {
    expect(removeCard(condition, "a")).toEqual(expected);
  });

  it("keeps groups that were already empty", () => {
    const condition = any(done("x"), all());
    expect(removeCard(condition, "a")).toEqual(condition);
  });

  it("leaves conditions that do not mention the card unchanged", () => {
    const condition = atLeast(2, done("x"), any(done("y"), done("z")), done("w"));
    expect(removeCard(condition, "a")).toEqual(condition);
  });

  it("does not modify its input", () => {
    const condition = all(done("a"), any(done("a"), done("b")));
    const snapshot: unknown = JSON.parse(JSON.stringify(condition));
    removeCard(condition, "a");
    expect(condition).toEqual(snapshot);
  });

  it("always returns a condition the schema accepts", () => {
    const tangled = any(
      atLeast(3, done("a"), done("b"), any(done("a")), all(done("a"), done("c"))),
      all(any(done("a")), atLeast(1, done("a"))),
    );
    for (const card of ["a", "b", "c", "missing"]) {
      expect(unlockConditionSchema.safeParse(removeCard(tangled, card)).success).toBe(true);
    }
  });
});

describe("createUnlockConditionShape", () => {
  const unlockConditionShape = createUnlockConditionShape();

  it("accepts and rejects the same input as the schema below the depth limit", () => {
    const samples: unknown[] = [
      done("a"),
      { type: "all", conditions: [] },
      { type: "atLeast", count: 2, conditions: [done("a"), done("b")] },
      { type: "atLeast", count: 3, conditions: [done("a"), done("b")] },
      { type: "any", conditions: [] },
      { type: "cardDone", card: "a", extra: true },
      nestedAll(MAX_GROUP_DEPTH),
    ];
    for (const sample of samples) {
      expect(unlockConditionShape.safeParse(sample).success).toBe(
        unlockConditionSchema.safeParse(sample).success,
      );
    }
  });
});
