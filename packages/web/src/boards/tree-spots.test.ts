import type { BoardDetail } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import {
  expectedAfter,
  isUnchangedFor,
  placingStep,
  requestFor,
  type ViewerChoices,
} from "./board-undo";
import { withCardAdded } from "./card-edits";
import { EMPTY_OWN_TREE } from "./own-tree";
import { CUSTOM_ARRANGEMENT } from "./tree-arrangement";
import { CARD_NODE_SIZE, type Point, treeShape } from "./tree-shape";
import {
  clearOfReserved,
  everyCardPlaced,
  isArranged,
  snapped,
  spotsToKeep,
  type TreeSpots,
  withTreeSpots,
} from "./tree-spots";

const CHOICES: ViewerChoices = {
  laneSorts: {},
  treeArrangement: CUSTOM_ARRANGEMENT,
  ownTree: EMPTY_OWN_TREE,
};

const SPOTS: TreeSpots = {
  spec: { x: 0, y: 0 },
  repo: { x: 0, y: 200 },
  api: { x: 400, y: 100 },
};

function overlap(one: Point, other: Point): boolean {
  return (
    Math.abs(one.x - other.x) < CARD_NODE_SIZE.width &&
    Math.abs(one.y - other.y) < CARD_NODE_SIZE.height
  );
}

function placesOf(board: BoardDetail): Record<string, Point> {
  return everyCardPlaced(treeShape(board, CUSTOM_ARRANGEMENT));
}

describe("snapped", () => {
  it("goes to the nearest point of the grid", () => {
    expect(snapped({ x: 31, y: -9 })).toEqual({ x: 40, y: 0 });
  });
});

describe("spotsToKeep", () => {
  it("keeps the cards without a place where the layout shows them", () => {
    const board = withTreeSpots(fixtureBoard(), { spec: { x: 0, y: 0 } });
    const layout = { cards: { spec: { x: 0, y: 0 }, api: { x: 336, y: 51 } }, routes: {} };

    expect(isArranged(fixtureBoard())).toBe(false);
    expect(isArranged(board)).toBe(true);
    expect(spotsToKeep(board, layout)).toEqual({ api: { x: 340, y: 60 } });
  });

  it("leaves out cards the API doesn't know yet", () => {
    const board = withCardAdded(fixtureBoard(), { columnId: "todo", title: "New" });
    const cards = Object.fromEntries(board.cards.map(({ id }) => [id, { x: 0, y: 0 }]));

    expect(Object.keys(spotsToKeep(board, { cards, routes: {} }))).toHaveLength(5);
  });
});

describe("everyCardPlaced", () => {
  it("keeps the places given, and puts the others by their links where no card is", () => {
    const places = placesOf(withTreeSpots(fixtureBoard(), SPOTS));

    expect(places).toMatchObject(SPOTS);
    // "docs" requires "spec", and "launch" requires "docs" and "api".
    expect(places.docs?.x).toBeGreaterThan(CARD_NODE_SIZE.width);
    expect(places.launch?.x).toBeGreaterThan((places.api?.x ?? 0) + CARD_NODE_SIZE.width);
    const all = Object.values(places);
    expect(all).toHaveLength(5);
    expect(
      all.some((one, index) => all.slice(index + 1).some((other) => overlap(one, other))),
    ).toBe(false);
  });

  it("puts a card left of those that require it, or below all without links", () => {
    const board = withTreeSpots(fixtureBoard(), { api: { x: 400, y: 100 } });
    expect(placesOf(board).repo).toMatchObject({ x: 60 });

    const unlinked = placesOf({ ...board, dependencies: [] });
    expect(unlinked.repo?.x).toBe(400);
    expect(unlinked.repo?.y).toBeGreaterThanOrEqual(100 + CARD_NODE_SIZE.height);
  });
});

describe("keeping clear of the cards the tree leaves out", () => {
  const hidden = { x: 400, y: 100 };

  it("places cards without a place of their own where none of them is", () => {
    const board = withTreeSpots(fixtureBoard(), { api: { x: 400, y: 300 } });
    const shape = treeShape(board, CUSTOM_ARRANGEMENT);
    // "launch" requires "api", so it goes right of it, where a card left out sits.
    const leftOut = { x: 740, y: 300 };
    const places = everyCardPlaced({ ...shape, reserved: [leftOut] });

    expect(overlap(places.launch ?? leftOut, leftOut)).toBe(false);
  });

  it("leaves cards dropped clear of them where they are", () => {
    const places = { api: { x: 400, y: 200 } };

    expect(clearOfReserved(places, [hidden])).toEqual(places);
  });

  it("moves cards dropped on one off it, as little as it takes, down first", () => {
    expect(clearOfReserved({ api: { x: 420, y: 120 } }, [hidden])).toEqual({
      api: { x: 420, y: 180 },
    });
    expect(clearOfReserved({ api: { x: 420, y: 80 } }, [hidden])).toEqual({
      api: { x: 420, y: 20 },
    });
    // Down is taken too.
    expect(clearOfReserved({ api: { x: 400, y: 120 } }, [hidden, { x: 400, y: 180 }])).toEqual({
      api: { x: 400, y: 20 },
    });
  });

  it("moves cards dropped together as one", () => {
    const moved = clearOfReserved({ api: { x: 400, y: 100 }, docs: { x: 100, y: 100 } }, [hidden]);

    expect(moved).toEqual({ api: { x: 400, y: 180 }, docs: { x: 100, y: 180 } });
  });
});

describe("undoing a move in the tree", () => {
  const board = fixtureBoard();
  const step = placingStep(board, "moving #1 Write the spec in the tree", SPOTS);
  const placed = withTreeSpots(board, SPOTS);
  const [transition] = step.transitions;
  if (transition === undefined) throw new Error("Expected a transition.");

  it("gives the cards back the places they had, or none", () => {
    expect(isUnchangedFor(placed, transition, "undo", CHOICES)).toBe(true);
    const request = requestFor(placed, transition, "undo");
    expect(request).toEqual({ kind: "placeCards", spots: { spec: null, repo: null, api: null } });
    if (request === undefined) throw new Error("Expected a request.");
    expect(isArranged(expectedAfter(placed, request))).toBe(false);
  });

  it("is refused once someone moved one of them, and passes over deleted ones", () => {
    const movedOn = withTreeSpots(placed, { api: { x: 0, y: 400 } });
    expect(isUnchangedFor(movedOn, transition, "undo", CHOICES)).toBe(false);
    const without = { ...placed, cards: placed.cards.filter(({ id }) => id !== "api") };
    expect(isUnchangedFor(without, transition, "undo", CHOICES)).toBe(true);
    expect(requestFor(without, transition, "undo")).toEqual({
      kind: "placeCards",
      spots: { spec: null, repo: null },
    });
  });
});
