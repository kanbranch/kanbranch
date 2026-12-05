import { describe, expect, it } from "vitest";
import type { ColumnCategory } from "./column-category";
import { type Dependency, DependencyGraph, UnknownNodeError } from "./graph";
import { type CardState, findLockedCards, invalidReferences } from "./locks";
import type { UnlockCondition } from "./unlock-condition";

function card(id: string, category: ColumnCategory, unlockCondition?: UnlockCondition): CardState {
  return { id, category, unlockCondition };
}

function requires(dependent: string, ...prerequisites: string[]): Dependency[] {
  return prerequisites.map((prerequisite) => ({ prerequisite, dependent }));
}

function done(id: string): UnlockCondition {
  return { type: "cardDone", card: id };
}

describe("findLockedCards", () => {
  it("leaves cards without prerequisites unlocked", () => {
    const cards = [card("a", "not_started"), card("b", "done")];
    expect(findLockedCards({ cards, dependencies: [] })).toEqual(new Set());
  });

  it("by default needs every prerequisite done", () => {
    const cards = [
      card("a", "done"),
      card("b", "done"),
      card("c", "active"),
      card("ready", "not_started"),
      card("waiting", "not_started"),
    ];
    const dependencies = [...requires("ready", "a", "b"), ...requires("waiting", "a", "c")];
    expect(findLockedCards({ cards, dependencies })).toEqual(new Set(["waiting"]));
  });

  it("uses a custom rule instead of the default", () => {
    const cards = [
      card("a", "done"),
      card("b", "not_started"),
      card("either", "not_started", { type: "any", conditions: [done("a"), done("b")] }),
      card("both", "not_started"),
    ];
    const dependencies = [...requires("either", "a", "b"), ...requires("both", "a", "b")];
    expect(findLockedCards({ cards, dependencies })).toEqual(new Set(["both"]));
  });

  it("judges each card on its own, so locks do not cascade", () => {
    // "a" is done but its rule now wants "new", which is not done yet.
    const cards = [card("new", "not_started"), card("a", "done"), card("b", "not_started")];
    const dependencies = [...requires("a", "new"), ...requires("b", "a")];
    expect(findLockedCards({ cards, dependencies })).toEqual(new Set(["a"]));
  });

  it("throws when a rule references a card not on the board", () => {
    const cards = [card("a", "not_started", done("ghost"))];
    expect(() => findLockedCards({ cards, dependencies: [] })).toThrow(UnknownNodeError);
  });

  it("throws when a dependency references a card not on the board", () => {
    const cards = [card("a", "not_started")];
    expect(() => findLockedCards({ cards, dependencies: requires("a", "ghost") })).toThrow(
      UnknownNodeError,
    );
  });
});

describe("invalidReferences", () => {
  const graph = new DependencyGraph({
    nodes: ["a", "b", "c", "target"],
    dependencies: requires("target", "a", "b"),
  });

  it("is empty when the rule only uses prerequisites, even if it skips some", () => {
    expect(invalidReferences("target", done("a"), graph)).toEqual([]);
  });

  it("lists every referenced card that is not a prerequisite", () => {
    const condition: UnlockCondition = {
      type: "any",
      conditions: [done("a"), { type: "all", conditions: [done("c"), done("target")] }],
    };
    expect(invalidReferences("target", condition, graph)).toEqual(["c", "target"]);
  });

  it("throws for a card not in the graph", () => {
    expect(() => invalidReferences("ghost", done("a"), graph)).toThrow(UnknownNodeError);
  });
});
