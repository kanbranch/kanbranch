import { describe, expect, it } from "vitest";
import {
  arrangedPositions,
  type Positioned,
  positionAgain,
  positionBefore,
  withSequentialPositions,
} from "./positions";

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

describe("positionAgain", () => {
  it("puts an item back where it was, or right after what took its place", () => {
    const [first, second, third] = siblings;
    if (!first || !second || !third) throw new Error("Expected three siblings.");
    const back = (others: Positioned[]) => ({
      id: "back",
      position: positionAgain(others, second.position),
    });

    expect(back([first, third]).position).toBe(second.position);
    expect(order([...siblings, back(siblings)])).toEqual(["a", "b", "back", "c"]);
    expect(order([first, second, back([first, second])])).toEqual(["a", "b", "back"]);
  });
});

describe("arrangedPositions", () => {
  it("orders the siblings named, then the others in their order, after every key held", () => {
    const arranged = arrangedPositions(siblings, ["c", "a"]);

    expect(order(arranged)).toEqual(["c", "a", "b"]);
    const last = siblings.at(-1)?.position ?? "";
    expect(arranged.every(({ position }) => position > last)).toBe(true);
  });

  it("refuses ids that are not siblings, or are named twice", () => {
    expect(() => arrangedPositions(siblings, ["a", "ghost"])).toThrow("ghost");
    expect(() => arrangedPositions(siblings, ["a", "a"])).toThrow("only once");
  });
});
