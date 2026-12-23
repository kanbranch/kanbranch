import { describe, expect, it } from "vitest";
import { midpointOf, pathLength, roundedPath, spotAlong, stepRoute } from "./edge-path";

const STEP = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 100 },
  { x: 120, y: 100 },
];

describe("roundedPath", () => {
  it("draws straight segments with rounded corners", () => {
    expect(roundedPath(STEP, 8)).toBe("M 0 0 L 32 0 Q 40 0 40 8 L 40 92 Q 40 100 48 100 L 120 100");
  });

  it("rounds less where segments are short, and passes over repeated points", () => {
    const short = [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 6, y: 0 },
      { x: 6, y: 50 },
    ];
    expect(roundedPath(short, 8)).toBe("M 0 0 L 3 0 Q 6 0 6 3 L 6 50");
  });

  it("draws a straight line between two points", () => {
    expect(roundedPath(STEP.slice(0, 2), 8)).toBe("M 0 0 L 40 0");
  });

  it("refuses a path without two distinct points", () => {
    expect(() =>
      roundedPath(
        [
          { x: 1, y: 1 },
          { x: 1, y: 1 },
        ],
        8,
      ),
    ).toThrow();
  });
});

describe("midpointOf", () => {
  it("finds the point halfway along the path's length", () => {
    expect(midpointOf(STEP)).toEqual({ x: 40, y: 70 });
    expect(midpointOf([{ x: 5, y: 5 }])).toEqual({ x: 5, y: 5 });
  });
});

describe("spotAlong", () => {
  it("finds the spot that far along, heading the way its segment goes", () => {
    expect(spotAlong(STEP, 20)).toEqual({ x: 20, y: 0, heading: 0 });
    expect(spotAlong(STEP, 60)).toEqual({ x: 40, y: 20, heading: 90 });
    expect(spotAlong(STEP.toReversed(), 30)).toEqual({ x: 90, y: 100, heading: 180 });
    expect(spotAlong(STEP.toReversed(), 100)).toEqual({ x: 40, y: 80, heading: -90 });
  });

  it("stops at the end of a shorter path, passing over repeated points", () => {
    expect(spotAlong([...STEP, { x: 120, y: 100 }], 500)).toEqual({ x: 120, y: 100, heading: 0 });
    expect(spotAlong([{ x: 5, y: 5 }], 10)).toEqual({ x: 5, y: 5, heading: 0 });
  });
});

describe("stepRoute", () => {
  it("steps across halfway to a card further right", () => {
    expect(stepRoute({ x: 0, y: 0 }, { x: 100, y: 60 }, 20)).toEqual([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 60 },
      { x: 100, y: 60 },
    ]);
  });

  it("goes around between the cards to one further left", () => {
    const route = stepRoute({ x: 100, y: 0 }, { x: 0, y: 60 }, 20);
    expect(route).toEqual([
      { x: 100, y: 0 },
      { x: 120, y: 0 },
      { x: 120, y: 30 },
      { x: -20, y: 30 },
      { x: -20, y: 60 },
      { x: 0, y: 60 },
    ]);
    expect(pathLength(route)).toBe(240);
  });
});
