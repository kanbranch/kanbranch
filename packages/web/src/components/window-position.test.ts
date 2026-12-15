import { describe, expect, it } from "vitest";
import { keptOnScreen, openingPosition, relativeRect, sameRect } from "./window-position";

const SCREEN = { width: 1280, height: 800 };
const WINDOW = { width: 800, height: 200 };

describe("keptOnScreen", () => {
  it("leaves a window that fits where it is", () => {
    expect(keptOnScreen({ x: 100, y: 50 }, WINDOW, SCREEN)).toEqual({ x: 100, y: 50 });
  });

  it("stops every edge at the screen's", () => {
    expect(keptOnScreen({ x: -30, y: -1 }, WINDOW, SCREEN)).toEqual({ x: 0, y: 0 });
    expect(keptOnScreen({ x: 900, y: 790 }, WINDOW, SCREEN)).toEqual({ x: 480, y: 600 });
  });

  it("keeps the top left corner of a window larger than the screen", () => {
    expect(keptOnScreen({ x: 40, y: 40 }, { width: 1400, height: 900 }, SCREEN)).toEqual({
      x: 0,
      y: 0,
    });
  });
});

describe("relativeRect", () => {
  const box = { x: 400, y: 64, width: 800, height: 200 };

  it("measures from the origin, keeping the size", () => {
    expect(relativeRect(box, { x: 256, y: 0 })).toEqual({ x: 144, y: 64, width: 800, height: 200 });
  });

  it("goes negative for a box left of or above the origin", () => {
    expect(relativeRect({ ...box, x: 100 }, { x: 256, y: 100 })).toEqual({
      x: -156,
      y: -36,
      width: 800,
      height: 200,
    });
  });

  it("counts the part of the page scrolled out of sight", () => {
    expect(relativeRect(box, { x: 256, y: -500 })).toEqual({
      x: 144,
      y: 564,
      width: 800,
      height: 200,
    });
  });
});

describe("sameRect", () => {
  it("compares boxes by value", () => {
    const box = { x: 1, y: 2, width: 3, height: 4 };
    expect(sameRect(box, { ...box })).toBe(true);
    expect(sameRect(box, { ...box, height: 5 })).toBe(false);
    expect(sameRect(box, undefined)).toBe(false);
    expect(sameRect(undefined, undefined)).toBe(true);
  });
});

describe("openingPosition", () => {
  it("centers the window across the content area, below its top", () => {
    const area = { left: 256, top: 0, width: 1024 };
    expect(openingPosition(area, 64, WINDOW, SCREEN)).toEqual({ x: 368, y: 64 });
  });

  it("counts from the top of the screen when the page is scrolled", () => {
    const area = { left: 256, top: -500, width: 1024 };
    expect(openingPosition(area, 64, WINDOW, SCREEN)).toEqual({ x: 368, y: 64 });
  });

  it("stays on the screen where the content area is narrower than the window", () => {
    const area = { left: 48, top: 48, width: 320 };
    expect(
      openingPosition(area, 64, { width: 336, height: 200 }, { width: 368, height: 260 }),
    ).toEqual({ x: 32, y: 60 });
  });
});
