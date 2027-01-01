import { describe, expect, it } from "vitest";
import {
  keptOnScreen,
  maximizedRect,
  openingPosition,
  resizedRect,
  sameRect,
} from "./window-position";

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

describe("resizedRect", () => {
  const rect = { x: 200, y: 100, width: 800, height: 300 };
  const min = { width: 320, height: 120 };
  const resized = (x: -1 | 0 | 1, y: -1 | 0 | 1, by: { x: number; y: number }) =>
    resizedRect(rect, { x, y }, by, min, SCREEN);

  it("moves only the edges on the side, while the opposite ones stay put", () => {
    expect(resized(1, 0, { x: 50, y: 70 })).toEqual({ ...rect, width: 850 });
    expect(resized(0, 1, { x: 50, y: 70 })).toEqual({ ...rect, height: 370 });
    expect(resized(-1, 0, { x: -50, y: 70 })).toEqual({ ...rect, x: 150, width: 850 });
    expect(resized(-1, -1, { x: 50, y: 70 })).toEqual({ x: 250, y: 170, width: 750, height: 230 });
  });

  it("stops at the edges of the screen", () => {
    expect(resized(1, 1, { x: 900, y: 900 })).toEqual({ ...rect, width: 1080, height: 700 });
    expect(resized(-1, -1, { x: -900, y: -900 })).toEqual({
      x: 0,
      y: 0,
      width: 1000,
      height: 400,
    });
  });

  it("stops at the smallest size, without pushing the opposite edges", () => {
    expect(resized(1, 1, { x: -900, y: -900 })).toEqual({ ...rect, ...min });
    expect(resized(-1, -1, { x: 900, y: 900 })).toEqual({ x: 680, y: 280, ...min });
  });

  it("lets a window that is already smaller than the smallest size only grow", () => {
    const small = { x: 0, y: 0, width: 280, height: 100 };
    const resize = (by: number) =>
      resizedRect(small, { x: 1, y: 1 }, { x: by, y: by }, min, SCREEN);
    expect(resize(-50)).toEqual(small);
    expect(resize(10)).toEqual({ ...small, width: 290, height: 110 });
  });
});

describe("maximizedRect", () => {
  it("takes the content area's width and the screen's height, but for the inset", () => {
    expect(maximizedRect({ left: 250, width: 1030 }, 5, SCREEN)).toEqual({
      x: 255,
      y: 5,
      width: 1020,
      height: 790,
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
