import { describe, expect, it } from "vitest";
import { DEFAULT_TREE_WHEEL, withWheelAction } from "./tree-wheel";

describe("withWheelAction", () => {
  it("swaps the actions of two ways to turn the wheel, so each keeps one", () => {
    expect(withWheelAction(DEFAULT_TREE_WHEEL, "plain", "vertical")).toEqual({
      plain: "vertical",
      shift: "horizontal",
      alt: "zoom",
    });
  });
});
