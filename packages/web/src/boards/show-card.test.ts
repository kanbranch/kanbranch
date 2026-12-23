import { describe, expect, it } from "vitest";
import { clearShift, clearSpot } from "./show-card";

const AREA = { x: 200, y: 50, width: 1000, height: 700 };
// A window in the middle of the area, leaving 200px on its left and right and 100px above and below.
const WINDOW = { x: 400, y: 150, width: 600, height: 500 };
const CARD = { width: 120, height: 40 };

describe("clearSpot", () => {
  it("leaves a card that shows clear of the window where it is", () => {
    expect(clearSpot(AREA, WINDOW, { x: 220, y: 300, ...CARD })).toBeUndefined();
    expect(clearSpot(AREA, WINDOW, { x: 600, y: 60, ...CARD })).toBeUndefined();
    expect(clearSpot(AREA, undefined, { x: 600, y: 300, ...CARD })).toBeUndefined();
  });

  it("moves a card under the window beside it, where it is nearest", () => {
    expect(clearSpot(AREA, WINDOW, { x: 820, y: 400, ...CARD })).toEqual({ x: 1100, y: 400 });
    expect(clearSpot(AREA, WINDOW, { x: 420, y: 400, ...CARD })).toEqual({ x: 300, y: 400 });
    expect(clearSpot(AREA, WINDOW, { x: 640, y: 160, ...CARD })).toEqual({ x: 700, y: 100 });
  });

  it("brings a card from beyond the area into it", () => {
    expect(clearSpot(AREA, WINDOW, { x: 1500, y: 400, ...CARD })).toEqual({ x: 1100, y: 400 });
    expect(clearSpot(AREA, undefined, { x: 1500, y: 400, ...CARD })).toEqual({ x: 700, y: 400 });
  });

  it("moves a card too wide for the sides above or below the window, else to the roomiest part", () => {
    const wide = { width: 300, height: 40 };
    expect(clearSpot(AREA, WINDOW, { x: 500, y: 400, ...wide })).toEqual({ x: 700, y: 700 });
    const big = { width: 300, height: 150 };
    expect(clearSpot(AREA, WINDOW, { x: 500, y: 400, ...big })).toEqual({ x: 700, y: 100 });
    const tall = { x: 0, y: 50, width: 600, height: 700 };
    expect(clearSpot(AREA, { ...WINDOW, y: 50, height: 700 }, tall)).toEqual({ x: 300, y: 400 });
  });

  it("takes the whole area beside a window that is elsewhere", () => {
    const aside = { x: 0, y: 150, width: 150, height: 500 };
    expect(clearSpot(AREA, aside, { x: 1500, y: 400, ...CARD })).toEqual({ x: 700, y: 400 });
  });
});

describe("clearShift", () => {
  it("leaves a card that shows clear of the window where it is", () => {
    expect(clearShift(AREA, WINDOW, { x: 220, y: 300, ...CARD })).toBe(0);
    expect(clearShift(AREA, WINDOW, { x: 600, y: 700, ...CARD })).toBe(0);
  });

  it("moves a card under the window to its nearest side", () => {
    expect(clearShift(AREA, WINDOW, { x: 820, y: 400, ...CARD })).toBe(220);
    expect(clearShift(AREA, WINDOW, { x: 440, y: 400, ...CARD })).toBe(-200);
  });

  it("moves a card too wide for either side to the roomier one", () => {
    const narrower = { ...WINDOW, x: 410 };
    expect(clearShift(AREA, narrower, { x: 600, y: 400, width: 250, height: 40 })).toBe(-420);
  });
});
