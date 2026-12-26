import { describe, expect, it } from "vitest";
import { DEFAULT_TREE_WHEEL, withWheelAction } from "@/settings/tree-wheel";
import { wheelEffect, zoomedAround } from "./tree-scroll";

const TURN = {
  deltaX: 0,
  deltaY: 0,
  deltaMode: WheelEvent.DOM_DELTA_PIXEL,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
};
const SCROLLS = withWheelAction(DEFAULT_TREE_WHEEL, "plain", "vertical");

describe("wheelEffect", () => {
  it("zooms, or scrolls when the viewer chose to", () => {
    const turn = { ...TURN, deltaY: 500 };
    expect(wheelEffect(turn, DEFAULT_TREE_WHEEL)).toEqual({ kind: "zoom", factor: 0.5 });
    expect(wheelEffect(turn, SCROLLS)).toEqual({ kind: "scroll", x: 0, y: 500 });
  });

  it("scrolls sideways by horizontal wheels either way", () => {
    const turn = { ...TURN, deltaX: 100, deltaY: 3 };
    expect(wheelEffect(turn, DEFAULT_TREE_WHEEL)).toEqual({ kind: "scroll", x: 100, y: 0 });
    expect(wheelEffect(turn, SCROLLS)).toEqual({ kind: "scroll", x: 100, y: 3 });
  });

  it("does what the held key says, whether or not the browser turned the wheel itself", () => {
    const shift = { ...TURN, shiftKey: true };
    const sideways = { kind: "scroll", x: 100, y: 0 };
    expect(wheelEffect({ ...shift, deltaY: 100 }, DEFAULT_TREE_WHEEL)).toEqual(sideways);
    expect(wheelEffect({ ...shift, deltaX: 100 }, DEFAULT_TREE_WHEEL)).toEqual(sideways);
    const zooms = withWheelAction(DEFAULT_TREE_WHEEL, "shift", "zoom");
    expect(wheelEffect({ ...shift, deltaX: 500 }, zooms)).toEqual({ kind: "zoom", factor: 0.5 });
    expect(wheelEffect({ ...TURN, altKey: true, deltaY: 100 }, DEFAULT_TREE_WHEEL)).toEqual({
      kind: "scroll",
      x: 0,
      y: 100,
    });
  });

  it("leaves Ctrl, which always zooms, to React Flow", () => {
    expect(wheelEffect({ ...TURN, deltaY: 100, ctrlKey: true }, SCROLLS)).toBeUndefined();
  });

  it("takes turns counted in lines", () => {
    const turn = { ...TURN, deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE };
    expect(wheelEffect(turn, SCROLLS)).toEqual({ kind: "scroll", x: 0, y: 60 });
  });
});

describe("zoomedAround", () => {
  it("keeps what shows at the point there", () => {
    const viewport = { x: 100, y: 50, zoom: 1 };
    expect(zoomedAround(viewport, { x: 300, y: 50 }, 2)).toEqual({ x: -100, y: 50, zoom: 2 });
  });
});
