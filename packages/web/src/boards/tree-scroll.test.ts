import { describe, expect, it } from "vitest";
import { scrollOf } from "./tree-scroll";

const TURN = {
  deltaX: 0,
  deltaY: 0,
  deltaMode: WheelEvent.DOM_DELTA_PIXEL,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
};

describe("scrollOf", () => {
  it("zooms up and down, or scrolls when the viewer chose to", () => {
    const turn = { ...TURN, deltaY: 100 };
    expect(scrollOf(turn, "zoom")).toBeUndefined();
    expect(scrollOf(turn, "scroll")).toEqual({ x: 0, y: 100 });
  });

  it("scrolls sideways by horizontal wheels either way", () => {
    const turn = { ...TURN, deltaX: 100, deltaY: 3 };
    expect(scrollOf(turn, "zoom")).toEqual({ x: 100, y: 0 });
    expect(scrollOf(turn, "scroll")).toEqual({ x: 100, y: 3 });
  });

  it("scrolls sideways with Shift, whether or not the browser turned the wheel itself", () => {
    const shift = { ...TURN, shiftKey: true };
    expect(scrollOf({ ...shift, deltaY: 100 }, "zoom")).toEqual({ x: 100, y: 0 });
    expect(scrollOf({ ...shift, deltaX: 100 }, "zoom")).toEqual({ x: 100, y: 0 });
  });

  it("always zooms with Ctrl", () => {
    expect(scrollOf({ ...TURN, deltaY: 100, ctrlKey: true }, "scroll")).toBeUndefined();
  });

  it("takes turns counted in lines", () => {
    const turn = { ...TURN, deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE };
    expect(scrollOf(turn, "scroll")).toEqual({ x: 0, y: 60 });
  });
});
