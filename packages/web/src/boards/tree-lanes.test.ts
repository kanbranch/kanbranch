import { describe, expect, it } from "vitest";
import { laidOutInLanes } from "./tree-lanes";
import { CARD_NODE_SIZE } from "./tree-shape";

describe("laidOutInLanes", () => {
  const { width, height } = CARD_NODE_SIZE;

  it("stacks the lanes that hold cards, keeping each card's column of links", () => {
    const { cards, lanes } = laidOutInLanes(
      {
        spec: { x: 0, y: 0 },
        repo: { x: 0, y: 100 },
        api: { x: 336, y: 50 },
        docs: { x: 336, y: 60 },
      },
      {
        order: ["todo", "doing", "done"],
        of: { spec: "done", repo: "todo", api: "todo", docs: "done" },
      },
    );

    expect(lanes.map(({ key }) => key)).toEqual(["todo", "done"]);
    const [todo, done] = lanes;
    expect(todo).toEqual({
      key: "todo",
      x: -40,
      y: 0,
      width: 336 + width + 80,
      height: 40 + height + 24,
    });
    expect(done?.y).toBe((todo?.height ?? 0) + 20);
    // Side by side in the layout, so side by side in their lane.
    expect(cards.repo).toEqual({ x: 0, y: 40 });
    expect(cards.api).toEqual({ x: 336, y: 40 });
    expect(cards.spec).toEqual({ x: 0, y: (done?.y ?? 0) + 40 });
    expect(cards.docs).toEqual({ x: 336, y: (done?.y ?? 0) + 40 });
  });

  it("gives cards of the same column of links rows of their own, closing the gaps between them", () => {
    const { cards, lanes } = laidOutInLanes(
      { a: { x: 0, y: 0 }, b: { x: 0, y: 500 }, c: { x: 336, y: 520 } },
      { order: ["one"], of: { a: "one", b: "one", c: "one" } },
    );

    expect(cards).toEqual({
      a: { x: 0, y: 40 },
      b: { x: 0, y: 40 + height + 24 },
      c: { x: 336, y: 40 + height + 24 },
    });
    expect(lanes[0]?.height).toBe(40 + (height + 24) + height + 24);
  });

  it("lays out nothing without cards", () => {
    expect(laidOutInLanes({}, { order: ["todo"], of: {} })).toEqual({ cards: {}, lanes: [] });
  });
});
