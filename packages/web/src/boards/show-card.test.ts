import { describe, expect, it } from "vitest";
import { clearShift, clearSpot, revealSpot, revealZoom } from "./show-card";

const AREA = { x: 200, y: 50, width: 1000, height: 700 };
// A window in the middle of the area, leaving 200px on its left and right and 100px above and below.
const WINDOW = { x: 400, y: 150, width: 600, height: 500 };
// As a maximized one, which also covers the page's bar, above the area.
const WINDOW_OVER_ALL = { x: 205, y: 5, width: 990, height: 740 };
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

describe("a window over the whole area", () => {
  it("counts as none, so the card shows once it is gone", () => {
    const inSight = { x: 600, y: 300, ...CARD };
    expect(clearSpot(AREA, WINDOW_OVER_ALL, inSight)).toBeUndefined();
    expect(clearShift(AREA, WINDOW_OVER_ALL, inSight)).toBe(0);
    const beyond = { x: 1500, y: 400, ...CARD };
    expect(clearSpot(AREA, WINDOW_OVER_ALL, beyond)).toEqual({ x: 700, y: 400 });
    expect(revealZoom(AREA, WINDOW_OVER_ALL, 240, 0.2)).toBe(0.9);
  });
});

describe("revealSpot", () => {
  it("leaves a card that shows clear and keeps its size where it is", () => {
    expect(revealSpot(AREA, WINDOW, { x: 220, y: 300, ...CARD }, 1)).toBeUndefined();
  });

  it("grows a card where it is while it still shows clear", () => {
    expect(revealSpot(AREA, WINDOW, { x: 1050, y: 300, ...CARD }, 1.5)).toEqual({
      x: 1110,
      y: 320,
    });
  });

  it("moves a card that would grow under the window as clearSpot does its grown box", () => {
    const grown = { x: 950, y: 380, width: 240, height: 80 };
    const spot = revealSpot(AREA, WINDOW, { x: 1010, y: 400, ...CARD }, 2);
    expect(spot).toEqual(clearSpot(AREA, WINDOW, grown));
    expect(spot).not.toEqual({ x: 1070, y: 420 });
  });
});

describe("revealZoom", () => {
  it("zooms in on a card to read it, as far as it fits beside the window", () => {
    expect(revealZoom(AREA, undefined, 240, 0.2)).toBe(0.9);
    expect(revealZoom(AREA, { ...WINDOW, x: 500, width: 200 }, 240, 0.2)).toBe(0.9);
    // 200 beside the window, less 16 on each side of the card.
    expect(revealZoom(AREA, WINDOW, 240, 0.2)).toBe(0.7);
  });

  it("keeps a closer zoom while the card fits, and zooms out for it to fit", () => {
    expect(revealZoom(AREA, undefined, 240, 1.5)).toBe(1.5);
    expect(revealZoom(AREA, { ...WINDOW, x: 500, width: 200 }, 240, 1.2)).toBe(1.2);
    expect(revealZoom(AREA, WINDOW, 240, 1.5)).toBe(0.7);
  });

  it("zooms out no further than half for a window that leaves no room beside it", () => {
    const wide = { ...WINDOW, x: 220, width: 960 };
    expect(revealZoom(AREA, wide, 240, 1)).toBe(0.5);
    expect(revealZoom(AREA, wide, 240, 0.2)).toBe(0.2);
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
