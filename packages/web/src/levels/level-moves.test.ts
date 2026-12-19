import type { Level } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { defaultReplacement, neighborPlacement } from "./level-moves";

const LEVELS: Level[] = ["low", "medium", "high"].map((id, index) => ({
  id,
  name: id,
  color: "gray",
  position: `a${index}`,
}));

describe("neighborPlacement", () => {
  it("moves a level one place up or down", () => {
    expect(neighborPlacement(LEVELS, "medium", "up")).toEqual({
      levelId: "medium",
      beforeId: "low",
    });
    expect(neighborPlacement(LEVELS, "low", "down")).toEqual({
      levelId: "low",
      beforeId: "high",
    });
    expect(neighborPlacement(LEVELS, "medium", "down")).toEqual({
      levelId: "medium",
      beforeId: undefined,
    });
  });

  it("goes nowhere past either end", () => {
    expect(neighborPlacement(LEVELS, "low", "up")).toBeUndefined();
    expect(neighborPlacement(LEVELS, "high", "down")).toBeUndefined();
  });

  it("refuses a level of another scale", () => {
    expect(() => neighborPlacement(LEVELS, "xl", "up")).toThrow(/xl/);
  });
});

describe("defaultReplacement", () => {
  it("is the level below, or above for the lowest, or none for the only one", () => {
    expect(defaultReplacement(LEVELS, "high")).toBe("medium");
    expect(defaultReplacement(LEVELS, "low")).toBe("medium");
    expect(defaultReplacement(LEVELS.slice(0, 1), "low")).toBeNull();
  });
});
