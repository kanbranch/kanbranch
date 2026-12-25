import { describe, expect, it } from "vitest";
import { hiddenSides, hidesSide } from "./scroll-overflow";

describe("hiddenSides", () => {
  it("finds nothing beyond a list that fits", () => {
    expect(hiddenSides(0, 300, 300)).toBe("none");
  });

  it("finds more at the end of a list scrolled to its start", () => {
    expect(hiddenSides(0, 300, 440)).toBe("end");
  });

  it("finds more on both sides of a list scrolled partway", () => {
    expect(hiddenSides(60, 300, 440)).toBe("both");
  });

  it("finds more at the start of a list scrolled to its end, short of a pixel too", () => {
    expect(hiddenSides(140, 300, 440)).toBe("start");
    expect(hiddenSides(139.5, 300, 440)).toBe("start");
  });
});

describe("hidesSide", () => {
  it("counts both sides as each", () => {
    expect(hidesSide("both", "start")).toBe(true);
    expect(hidesSide("both", "end")).toBe(true);
    expect(hidesSide("end", "start")).toBe(false);
    expect(hidesSide("none", "end")).toBe(false);
  });
});
