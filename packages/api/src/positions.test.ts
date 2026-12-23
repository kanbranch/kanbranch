import { describe, expect, it } from "vitest";
import {
  arrangedOrder,
  orderWithBefore,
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

describe("orderWithBefore", () => {
  it("puts the item before the one named, or last", () => {
    expect(orderWithBefore(["a", "b", "c"], "x", "b")).toEqual(["a", "x", "b", "c"]);
    expect(orderWithBefore(["a", "b"], "x", undefined)).toEqual(["a", "b", "x"]);
  });

  it("refuses an item to go before that is not in the order", () => {
    expect(orderWithBefore(["a", "b"], "x", "ghost")).toBeUndefined();
  });
});

describe("arrangedOrder", () => {
  it("orders the items named, then the others in their order", () => {
    expect(arrangedOrder(["a", "b", "c"], ["c", "a"])).toEqual(["c", "a", "b"]);
  });

  it("refuses ids that are not in the order, or are named twice", () => {
    expect(() => arrangedOrder(["a", "b"], ["a", "ghost"])).toThrow("ghost");
    expect(() => arrangedOrder(["a", "b"], ["a", "a"])).toThrow("only once");
  });
});
