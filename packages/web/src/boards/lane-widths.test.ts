import { describe, expect, it } from "vitest";
import {
  clampWidth,
  laneWidthsFromStorage,
  storedLaneWidths,
  widthAfterKey,
  withLaneWidth,
} from "./lane-widths";

const LIMITS = { min: 200, max: 600 };

describe("clampWidth", () => {
  it("keeps widths within the limits, in whole pixels", () => {
    expect(clampWidth(300.4, LIMITS)).toBe(300);
    expect(clampWidth(120, LIMITS)).toBe(200);
    expect(clampWidth(900, LIMITS)).toBe(600);
  });
});

describe("withLaneWidth", () => {
  it("sets one column's width and keeps the others'", () => {
    expect(withLaneWidth({ todo: 300 }, ["todo", "done"], "done", 420.6)).toEqual({
      todo: 300,
      done: 421,
    });
  });

  it("takes a column back to the default without a width", () => {
    expect(withLaneWidth({ todo: 300, done: 420 }, ["todo", "done"], "todo", undefined)).toEqual({
      done: 420,
    });
  });

  it("forgets columns the board no longer has", () => {
    expect(withLaneWidth({ gone: 300 }, ["todo"], "todo", 250)).toEqual({ todo: 250 });
  });
});

describe("widthAfterKey", () => {
  it("moves the edge with the arrows and to the limits with Home and End", () => {
    expect(widthAfterKey(300, "ArrowRight", LIMITS)).toBe(316);
    expect(widthAfterKey(300, "ArrowLeft", LIMITS)).toBe(284);
    expect(widthAfterKey(596, "ArrowRight", LIMITS)).toBe(600);
    expect(widthAfterKey(300, "Home", LIMITS)).toBe(200);
    expect(widthAfterKey(300, "End", LIMITS)).toBe(600);
  });

  it("leaves other keys alone", () => {
    expect(widthAfterKey(300, "Enter", LIMITS)).toBeUndefined();
  });
});

describe("laneWidthsFromStorage", () => {
  it("reads what storedLaneWidths writes", () => {
    const widths = { todo: 300, done: 420 };
    expect(laneWidthsFromStorage(storedLaneWidths(widths))).toEqual(widths);
  });

  it("starts over from nothing or something else", () => {
    expect(laneWidthsFromStorage(null)).toEqual({});
    expect(laneWidthsFromStorage("not json")).toEqual({});
    expect(laneWidthsFromStorage("[300]")).toEqual({});
  });

  it("leaves out anything but positive numbers", () => {
    expect(laneWidthsFromStorage('{"todo":300,"done":"wide","doing":-5,"x":null}')).toEqual({
      todo: 300,
    });
  });
});
