import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { graphOf } from "./dependency-edits";
import {
  dependencyOfDrag,
  dragHint,
  readingOrder,
  treeEdges,
  treeNodes,
  withNodesMoved,
  withRoutesDropped,
  withSelections,
} from "./tree-elements";
import type { TreeLayout } from "./tree-shape";

/** Every fixture card placed, one per row. */
function fullLayout(): TreeLayout {
  return {
    cards: Object.fromEntries(
      fixtureBoard().cards.map((card, index) => [card.id, { x: 0, y: index * 100 }]),
    ),
    routes: {},
  };
}

describe("treeNodes", () => {
  it("makes a fixed-size node per placed card, carrying its column", () => {
    const nodes = treeNodes(fixtureBoard(), { cards: { spec: { x: 10, y: 20 } }, routes: {} });

    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({
      id: "spec",
      type: "card",
      position: { x: 10, y: 20 },
      width: 240,
      height: 76,
      draggable: true,
      deletable: false,
    });
    expect(nodes[0]?.data.column.name).toBe("Done");
  });
});

describe("cards on the move", () => {
  it("shows the moved cards where they are, and their links without their old routes", () => {
    const board = fixtureBoard();
    const route = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const layout = {
      ...fullLayout(),
      routes: { "spec->docs": route, "repo->api": route },
    };
    const moved = { spec: { x: 40, y: 60 } };

    const nodes = withNodesMoved(treeNodes(board, layout), moved);
    expect(nodes.find(({ id }) => id === "spec")?.position).toEqual({ x: 40, y: 60 });
    expect(nodes.find(({ id }) => id === "repo")?.position).toEqual(layout.cards.repo);

    const edges = withRoutesDropped(treeEdges(board, layout, new Set()), moved);
    expect(edges.find(({ id }) => id === "spec->docs")?.data?.route).toBeUndefined();
    expect(edges.find(({ id }) => id === "repo->api")?.data?.route).toEqual(route);
  });
});

describe("readingOrder", () => {
  it("reads the tree from the left, each layer from the top", () => {
    const nodes = treeNodes(fixtureBoard(), {
      cards: {
        launch: { x: 600, y: 0 },
        api: { x: 300, y: 100 },
        docs: { x: 300, y: 0 },
        repo: { x: 0, y: 100 },
        spec: { x: 0, y: 0 },
      },
      routes: {},
    });

    expect(readingOrder(nodes)).toEqual(["spec", "repo", "docs", "api", "launch"]);
  });
});

describe("treeEdges", () => {
  it("runs each edge from prerequisite to dependent and marks done prerequisites", () => {
    const edges = treeEdges(fixtureBoard(), fullLayout(), new Set());

    const specToApi = edges.find((edge) => edge.id === "spec->api");
    expect(specToApi).toMatchObject({ source: "spec", target: "api", selected: false });
    expect(specToApi?.data).toEqual({ gating: true, met: true });
  });

  it("gives each edge the route its layout found for it", () => {
    const route = [
      { x: 240, y: 38 },
      { x: 300, y: 38 },
    ];
    const edges = treeEdges(
      fixtureBoard(),
      { ...fullLayout(), routes: { "spec->api": route } },
      new Set(),
    );

    expect(edges.find((edge) => edge.id === "spec->api")?.data?.route).toEqual(route);
    expect(edges.find((edge) => edge.id === "repo->api")?.data?.route).toBeUndefined();
    expect(edges.find((edge) => edge.id === "repo->api")?.data).toEqual({
      gating: true,
      met: false,
    });
  });

  it("marks prerequisites a custom rule leaves out as not gating", () => {
    const board = fixtureBoard();
    board.dependencies.push({ prerequisiteId: "spec", dependentId: "launch" });

    const edges = treeEdges(board, fullLayout(), new Set());

    expect(edges.find((edge) => edge.id === "spec->launch")?.data?.gating).toBe(false);
    expect(edges.find((edge) => edge.id === "docs->launch")?.data?.gating).toBe(true);
  });

  it("keeps selection and skips edges whose cards are not placed yet", () => {
    const { launch: _unplaced, ...cards } = fullLayout().cards;
    const edges = treeEdges(fixtureBoard(), { cards, routes: {} }, new Set(["spec->docs"]));

    expect(edges.map((edge) => edge.id)).toEqual(["spec->api", "repo->api", "spec->docs"]);
    expect(edges.filter((edge) => edge.selected).map((edge) => edge.id)).toEqual(["spec->docs"]);
  });
});

describe("dependencyOfDrag", () => {
  it("makes the hovered card require the card dragged from its right side", () => {
    expect(dependencyOfDrag("spec", "source", "repo")).toEqual({
      prerequisiteId: "spec",
      dependentId: "repo",
    });
  });

  it("makes the card dragged from its left side require the hovered card", () => {
    expect(dependencyOfDrag("spec", "target", "repo")).toEqual({
      prerequisiteId: "repo",
      dependentId: "spec",
    });
  });
});

describe("withSelections", () => {
  it("adds and removes ids as React Flow selects and deselects", () => {
    const selected = withSelections(new Set(["a", "b"]), [
      { id: "b", selected: false },
      { id: "c", selected: true },
    ]);

    expect([...selected]).toEqual(["a", "c"]);
  });
});

describe("dragHint", () => {
  const board = fixtureBoard();
  const graph = graphOf(board);

  it("says where to drop while nothing is hovered", () => {
    expect(dragHint(board, graph, { cardId: "spec", handle: "source" }, undefined)).toEqual({
      text: 'Drop on the card that should require "Write the spec".',
      refused: false,
    });
    expect(dragHint(board, graph, { cardId: "spec", handle: "target" }, undefined)).toEqual({
      text: 'Drop on the card "Write the spec" should require.',
      refused: false,
    });
  });

  it("names the dependency a drop would add", () => {
    const hint = dragHint(
      board,
      graph,
      { cardId: "repo", handle: "source" },
      { cardId: "docs", handle: "target" },
    );

    expect(hint).toEqual({
      text: '"Write the docs" will require "Set up the repository".',
      refused: false,
    });
  });

  it("explains a refusal", () => {
    const hint = dragHint(
      board,
      graph,
      { cardId: "spec", handle: "target" },
      { cardId: "launch", handle: "source" },
    );

    expect(hint.refused).toBe(true);
    expect(hint.text).toMatch(/^That would close a loop/);
  });

  it("ignores a handle on the same side as the one dragged from", () => {
    const hint = dragHint(
      board,
      graph,
      { cardId: "spec", handle: "source" },
      { cardId: "launch", handle: "source" },
    );

    expect(hint.refused).toBe(false);
    expect(hint.text).toMatch(/^Drop on/);
  });
});
