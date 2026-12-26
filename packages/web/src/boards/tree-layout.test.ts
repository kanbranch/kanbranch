import { describe, expect, it } from "vitest";
import type { Rect } from "@/components/window-position";
import { fixtureBoard } from "./board-fixture";
import { applyPlacement } from "./card-moves";
import { CUSTOM_ARRANGEMENT, LINKS_ORDER } from "./tree-arrangement";
import { groupsFromLanes } from "./tree-groups";
import { layoutTree } from "./tree-layout";
import { CARD_NODE_SIZE, edgeIdOf, type Point, type TreeShape, treeShape } from "./tree-shape";
import { spotsShown, TREE_GRID, withTreeSpots } from "./tree-spots";

describe("treeShape", () => {
  it("lists cards and dependencies in a fixed order", () => {
    expect(treeShape(fixtureBoard(), CUSTOM_ARRANGEMENT)).toEqual({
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

  it("has the viewer's places only when arranged as they put them", () => {
    const board = withTreeSpots(fixtureBoard(), { spec: { x: 20, y: 40 } });

    expect(treeShape(board, CUSTOM_ARRANGEMENT).spots).toEqual({ spec: { x: 20, y: 40 } });
    expect(treeShape(board, { kind: "links", order: LINKS_ORDER }).spots).toEqual({});
    expect(treeShape(board, { kind: "lanes", by: "column", order: LINKS_ORDER }).spots).toEqual({});
  });

  it("has each card's lane when in lanes, which moves between columns change", () => {
    const board = fixtureBoard();
    const moved = applyPlacement(board, { cardId: "repo", columnId: "done", beforeId: "spec" });
    const byCategory = { kind: "lanes", by: "category", order: LINKS_ORDER } as const;

    expect(treeShape(board, byCategory).lanes).toEqual({
      order: ["not_started", "active", "done"],
      of: {
        spec: "done",
        api: "active",
        repo: "not_started",
        docs: "not_started",
        launch: "not_started",
      },
    });
    expect(treeShape(moved, byCategory)).not.toEqual(treeShape(board, byCategory));
    expect(
      treeShape(board, { kind: "lanes", by: "column", order: LINKS_ORDER }).lanes?.order,
    ).toEqual(["todo", "doing", "done", "archive"]);
  });

  it("has the cards in the arrangement's order, unless it is by links", () => {
    const board = fixtureBoard();
    const rated = {
      ...board,
      cards: board.cards.map((card) =>
        card.id === "docs" || card.id === "repo" ? { ...card, priorityId: "high" } : card,
      ),
    };
    const byPriority = { kind: "links", order: { key: "priority", order: "desc" } } as const;

    expect(treeShape(rated, byPriority).ranked).toEqual(["docs", "repo", "api", "launch", "spec"]);
    expect(treeShape(rated, { kind: "links", order: LINKS_ORDER }).ranked).toBeUndefined();
    expect(treeShape(rated, CUSTOM_ARRANGEMENT).ranked).toBeUndefined();
  });

  it("leaves out the cards of the columns given, keeping their places clear in custom", () => {
    const board = withTreeSpots(fixtureBoard(), {
      spec: { x: 0, y: 0 },
      api: { x: 400, y: 100 },
    });
    const leftOut = new Set(["done"]);
    const custom = treeShape(board, CUSTOM_ARRANGEMENT, leftOut);

    expect(custom.cardIds).toEqual(["api", "docs", "launch", "repo"]);
    expect(custom.dependencies).toEqual([
      { prerequisiteId: "api", dependentId: "launch" },
      { prerequisiteId: "docs", dependentId: "launch" },
      { prerequisiteId: "repo", dependentId: "api" },
    ]);
    expect(custom.spots).toEqual({ api: { x: 400, y: 100 } });
    expect(custom.reserved).toEqual([{ x: 0, y: 0 }]);
    const byColumn = { kind: "lanes", by: "column", order: LINKS_ORDER } as const;
    const lanes = treeShape(board, byColumn, leftOut);
    expect(lanes.reserved).toBeUndefined();
    expect(Object.keys(lanes.lanes?.of ?? {}).toSorted()).toEqual(custom.cardIds);
  });

  it("stays the same when cards move between columns", () => {
    const board = fixtureBoard();
    const moved = applyPlacement(board, { cardId: "repo", columnId: "done", beforeId: "spec" });

    expect(treeShape(moved, CUSTOM_ARRANGEMENT)).toEqual(treeShape(board, CUSTOM_ARRANGEMENT));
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
    const shape = treeShape(fixtureBoard(), CUSTOM_ARRANGEMENT);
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
    ["the fixture board", treeShape(fixtureBoard(), CUSTOM_ARRANGEMENT)],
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

  it("places the cards around the places of those it leaves out", async () => {
    const board = withTreeSpots(fixtureBoard(), { spec: { x: 0, y: 0 } });
    const layout = await layoutTree(treeShape(board, CUSTOM_ARRANGEMENT, new Set(["done"])));

    expect(Object.keys(layout.cards).toSorted()).toEqual(["api", "docs", "launch", "repo"]);
    for (const spot of Object.values(layout.cards)) {
      expect(
        Math.abs(spot.x) < CARD_NODE_SIZE.width && Math.abs(spot.y) < CARD_NODE_SIZE.height,
      ).toBe(false);
    }
  });

  it("puts cards in lanes, one under the other, still left of what requires them", async () => {
    const board = fixtureBoard();
    const shape = treeShape(board, { kind: "lanes", by: "category", order: LINKS_ORDER });
    const layout = await layoutTree(shape);
    const lanes = layout.lanes ?? [];

    expect(lanes.map(({ key }) => key)).toEqual(["not_started", "active", "done"]);
    for (const [index, lane] of lanes.entries()) {
      const next = lanes[index + 1];
      if (next !== undefined) {
        // One line of the dots between them, which are a grid step apart.
        expect(next.y - (lane.y + lane.height)).toBe(TREE_GRID);
      }
    }
    for (const [cardId, spot] of Object.entries(layout.cards)) {
      const lane = lanes.find(({ key }) => key === shape.lanes?.of[cardId]);
      if (lane === undefined) {
        throw new Error(`Expected ${cardId} in a lane.`);
      }
      expect(spot.y).toBeGreaterThanOrEqual(lane.y);
      expect(spot.y + CARD_NODE_SIZE.height).toBeLessThanOrEqual(lane.y + lane.height);
      expect(spot.x).toBeGreaterThanOrEqual(lane.x);
      expect(spot.x + CARD_NODE_SIZE.width).toBeLessThanOrEqual(lane.x + lane.width);
    }
    for (const { prerequisiteId, dependentId } of shape.dependencies) {
      const prerequisite = layout.cards[prerequisiteId];
      const dependent = layout.cards[dependentId];
      expect((prerequisite?.x ?? 0) + CARD_NODE_SIZE.width).toBeLessThan(dependent?.x ?? 0);
    }
    expect(Object.keys(layout.routes).toSorted()).toEqual(
      shape.dependencies.map(edgeIdOf).toSorted(),
    );
  });

  it.each([
    ["links", { kind: "links", order: LINKS_ORDER }],
    ["lanes", { kind: "lanes", by: "column", order: LINKS_ORDER }],
  ] as const)(
    "looks the same by %s once the viewer makes it their own",
    async (_name, automatic) => {
      const board = fixtureBoard();
      const layout = await layoutTree(treeShape(board, automatic));
      const own = withTreeSpots(board, spotsShown(board, layout));

      const { cards, routes } = await layoutTree(treeShape(own, CUSTOM_ARRANGEMENT));
      expect(cards).toEqual(layout.cards);
      expect(routes).toEqual(layout.routes);
      if (automatic.kind === "lanes") {
        const lanes = layout.lanes ?? [];
        expect(groupsFromLanes(board, automatic.by, lanes).map(boxOf)).toEqual(lanes.map(boxOf));
      }
    },
  );

  it("keeps the cards of each layer in the order it is given", async () => {
    const dependencies = ["first", "second", "third"].map((dependentId) => ({
      prerequisiteId: "start",
      dependentId,
    }));
    const shape = { cardIds: ["first", "second", "start", "third"], dependencies, spots: {} };
    const heights = async (ranked: readonly string[]) => {
      const { cards } = await layoutTree({ ...shape, ranked });
      return ["first", "second", "third"].toSorted(
        (one, other) => (cards[one]?.y ?? 0) - (cards[other]?.y ?? 0),
      );
    };

    expect(await heights(["start", "third", "first", "second"])).toEqual([
      "third",
      "first",
      "second",
    ]);
    expect(await heights(["second", "start", "first", "third"])).toEqual([
      "second",
      "first",
      "third",
    ]);
  });

  it("puts cards without links in rows, or in the first column of links as a list", async () => {
    const ranked = ["f", "e", "d", "c", "b", "a"];
    const dependencies = [{ prerequisiteId: "d", dependentId: "a" }];
    const shape = { cardIds: ranked.toSorted(), dependencies, spots: {}, ranked };
    const columnsOf = (cards: Readonly<Record<string, Point>>, ids: readonly string[]) =>
      new Set(ids.map((id) => cards[id]?.x)).size;
    const unlinked = ["f", "e", "c", "b"];

    const { cards: grid } = await layoutTree(shape);
    expect(columnsOf(grid, unlinked)).toBeGreaterThan(1);

    const { cards: list } = await layoutTree({ ...shape, asList: true });
    const first = ranked.slice(0, 5);
    expect(columnsOf(list, first)).toBe(1);
    expect(first.toSorted((one, other) => (list[one]?.y ?? 0) - (list[other]?.y ?? 0))).toEqual(
      first,
    );
    expect(list.a?.x).toBeGreaterThan(list.d?.x ?? 0);
  });

  it("keeps every card that requires none in the first column of a list", async () => {
    // ELK would put `late` right before `last`, for a shorter link.
    const dependencies = [
      { prerequisiteId: "start", dependentId: "middle" },
      { prerequisiteId: "late", dependentId: "last" },
      { prerequisiteId: "middle", dependentId: "last" },
    ];
    const cardIds = ["last", "late", "middle", "start"];
    const { cards } = await layoutTree({ cardIds, dependencies, spots: {}, asList: true });

    expect(cards.late?.x).toBe(cards.start?.x);
    expect(cards.middle?.x).toBeGreaterThan(cards.start?.x ?? 0);
    expect(cards.last?.x).toBeGreaterThan(cards.middle?.x ?? 0);
  });

  it("lays out an empty board", async () => {
    expect(await layoutTree({ cardIds: [], dependencies: [], spots: {} })).toEqual({
      cards: {},
      routes: {},
    });
  });
});

function boxOf({ x, y, width, height }: Rect): Rect {
  return { x, y, width, height };
}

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
