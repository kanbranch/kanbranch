import { describe, expect, it } from "vitest";
import { type Positioned, positionBefore, withSequentialPositions } from "./positions";

const siblings: Positioned[] = withSequentialPositions([{ id: "a" }, { id: "b" }, { id: "c" }]);

function order(items: readonly Positioned[]): string[] {
  return items
    .toSorted((left, right) => (left.position < right.position ? -1 : 1))
    .map((item) => item.id);
}

describe("withSequentialPositions", () => {
  it("gives increasing keys in the order given", () => {
    const keys = siblings.map((sibling) => sibling.position);
    expect(keys).toEqual(keys.toSorted());
    expect(new Set(keys).size).toBe(3);
  });
});

describe("positionBefore", () => {
  it("places last when no sibling is named", () => {
    const placed = { id: "new", position: positionBefore(siblings, undefined) ?? "" };
    expect(order([...siblings, placed])).toEqual(["a", "b", "c", "new"]);
  });

  it("places first, in the middle, or right before the last sibling", () => {
    for (const [beforeId, expected] of [
      ["a", ["new", "a", "b", "c"]],
      ["b", ["a", "new", "b", "c"]],
      ["c", ["a", "b", "new", "c"]],
    ] as const) {
      const placed = { id: "new", position: positionBefore(siblings, beforeId) ?? "" };
      expect(order([...siblings, placed])).toEqual(expected);
    }
  });

  it("places into an empty list", () => {
    expect(positionBefore([], undefined)).toBeTypeOf("string");
  });

  it("returns undefined for a sibling that is not in the list", () => {
    expect(positionBefore(siblings, "ghost")).toBeUndefined();
  });
});
