import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { applyPlacement } from "./card-moves";
import { CARD_NODE_SIZE, layoutTree, treeShape } from "./tree-layout";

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
    });
  });

  it("stays the same when cards move between columns", () => {
    const board = fixtureBoard();
    const moved = applyPlacement(board, { cardId: "repo", columnId: "done", beforeId: "spec" });

    expect(treeShape(moved)).toEqual(treeShape(board));
  });
});

describe("layoutTree", () => {
  it("places every card, each prerequisite left of what requires it", async () => {
    const shape = treeShape(fixtureBoard());
    const layout = await layoutTree(shape);

    expect(Object.keys(layout).toSorted()).toEqual(shape.cardIds);
    for (const { prerequisiteId, dependentId } of shape.dependencies) {
      const prerequisite = layout[prerequisiteId];
      const dependent = layout[dependentId];
      if (prerequisite === undefined || dependent === undefined) {
        throw new Error(`Expected ${prerequisiteId} and ${dependentId} to be placed.`);
      }
      expect(prerequisite.x + CARD_NODE_SIZE.width).toBeLessThan(dependent.x);
    }
  });

  it("lays out an empty board", async () => {
    expect(await layoutTree({ cardIds: [], dependencies: [] })).toEqual({});
  });
});
