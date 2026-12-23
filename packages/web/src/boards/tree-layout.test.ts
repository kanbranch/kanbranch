import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { applyPlacement } from "./card-moves";
import { layoutTree } from "./tree-layout";
import { CARD_NODE_SIZE, edgeIdOf, type Point, type TreeShape, treeShape } from "./tree-shape";

describe("treeShape", () => {
  it("lists cards and dependencies in a fixed order", () => {
    expect(treeShape(fixtureBoard())).toEqual({
      cardIds: ["api", "docs", "launch", "repo", "spec"],
      dependencies: [
        { prerequisiteId: "api", dependentId: "launch" },
        { prerequisiteId: "docs", dependentId: "launch" },
        { prerequisiteId: "repo", dependentId: "api" },
        { prerequisiteId: "spec", dependentId: "api" },
        { prerequisiteId: "spec", dependentId: "docs" },
      ],
      spots: {},
    });
  });

  it("stays the same when cards move between columns", () => {
    const board = fixtureBoard();
    const moved = applyPlacement(board, { cardId: "repo", columnId: "done", beforeId: "spec" });

    expect(treeShape(moved)).toEqual(treeShape(board));
  });
});

/** Links that pass other cards' layers, which the fixture board lacks. */
const SPANNING_SHAPE: TreeShape = (() => {
  const links = [
    ["repo", "api"],
    ["spec", "api"],
    ["spec", "docs"],
    ["design", "ui"],
    ["api", "ui"],
    ["api", "auth"],
    ["auth", "tests"],
    ["ui", "tests"],
    ["tests", "beta"],
    ["beta", "launch"],
    ["docs", "launch"],
    ["repo", "launch"],
    ["spec", "blog"],
    ["launch", "blog"],
    ["design", "beta"],
  ] as const;
  return {
    cardIds: [...new Set(links.flat())].toSorted(),
    dependencies: links.map(([prerequisiteId, dependentId]) => ({ prerequisiteId, dependentId })),
    spots: {},
  };
})();

describe("layoutTree", () => {
  it("places every card, each prerequisite left of what requires it", async () => {
    const shape = treeShape(fixtureBoard());
    const layout = await layoutTree(shape);

    expect(Object.keys(layout.cards).toSorted()).toEqual(shape.cardIds);
    for (const { prerequisiteId, dependentId } of shape.dependencies) {
      const prerequisite = layout.cards[prerequisiteId];
      const dependent = layout.cards[dependentId];
      if (prerequisite === undefined || dependent === undefined) {
        throw new Error(`Expected ${prerequisiteId} and ${dependentId} to be placed.`);
      }
      expect(prerequisite.x + CARD_NODE_SIZE.width).toBeLessThan(dependent.x);
    }
  });

  it.each([
    ["the fixture board", treeShape(fixtureBoard())],
    ["links that span layers", SPANNING_SHAPE],
  ])(
    "routes each link of %s from one card's right side to the other's left, around cards",
    async (_name, shape) => {
      const layout = await layoutTree(shape);

      expect(Object.keys(layout.routes).toSorted()).toEqual(
        shape.dependencies.map(edgeIdOf).toSorted(),
      );
      for (const dependency of shape.dependencies) {
        const route = layout.routes[edgeIdOf(dependency)] ?? [];
        const prerequisite = layout.cards[dependency.prerequisiteId];
        const dependent = layout.cards[dependency.dependentId];
        if (prerequisite === undefined || dependent === undefined) {
          throw new Error(`Expected ${edgeIdOf(dependency)}'s cards to be placed.`);
        }
        expect(isOnSide(route[0], prerequisite, "right")).toBe(true);
        expect(isOnSide(route.at(-1), dependent, "left")).toBe(true);
        for (const [index, point] of route.entries()) {
          const next = route[index + 1];
          if (next !== undefined) {
            expect(point.x === next.x || point.y === next.y).toBe(true);
            for (const card of Object.values(layout.cards)) {
              expect(crossesInside(point, next, card)).toBe(false);
            }
          }
        }
      }
    },
  );

  it("lays out an empty board", async () => {
    expect(await layoutTree({ cardIds: [], dependencies: [], spots: {} })).toEqual({
      cards: {},
      routes: {},
    });
  });
});

/** Whether `point` is on the left or right side of the card at `card`. */
function isOnSide(point: Point | undefined, card: Point, side: "left" | "right"): boolean {
  const { width, height } = CARD_NODE_SIZE;
  const x = side === "left" ? card.x : card.x + width;
  return point?.x === x && point.y >= card.y && point.y <= card.y + height;
}

/** Whether the straight segment from `from` to `to` passes through the inside of a card at `card`. */
function crossesInside(from: Point, to: Point, card: Point): boolean {
  const { width, height } = CARD_NODE_SIZE;
  const [left, right] = [Math.min(from.x, to.x), Math.max(from.x, to.x)];
  const [top, bottom] = [Math.min(from.y, to.y), Math.max(from.y, to.y)];
  return left < card.x + width && right > card.x && top < card.y + height && bottom > card.y;
}

describe("edgeIdOf", () => {
  it("matches the ids treeEdges gives", () => {
    expect(edgeIdOf({ prerequisiteId: "spec", dependentId: "api" })).toBe("spec->api");
  });
});
