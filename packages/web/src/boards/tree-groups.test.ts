import type { TreeGroup } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import {
  cardLevels,
  cardsInGroup,
  groupAt,
  groupsFromLanes,
  groupsMovingWith,
  heldCards,
  reachPast,
  rectAround,
  resizedGroup,
  stackedGroups,
  withGroupAdded,
  withGroupLocked,
  withGroupRaised,
} from "./tree-groups";
import { laidOutInLanes } from "./tree-lanes";

const group = (id: string, x: number, y: number, width = 400, height = 200): TreeGroup => ({
  id,
  name: id,
  x,
  y,
  width,
  height,
});

describe("groups of the tree", () => {
  it("adds them on the grid, each with an id of its own", () => {
    const groups = withGroupAdded([group("g2", 0, 0)], "New", {
      x: 3,
      y: 11,
      width: 90,
      height: 99,
    });
    expect(groups[1]).toEqual({ id: "g3", name: "New", x: 0, y: 20, width: 100, height: 100 });
    expect(
      withGroupAdded([group("g2", 0, 0), group("g3", 0, 0)], "New", group("", 0, 0))[2]?.id,
    ).toBe("g4");
  });

  it("goes around cards with room for its name", () => {
    expect(
      rectAround([
        { x: 0, y: 0 },
        { x: 400, y: 100 },
      ]),
    ).toEqual({ x: -40, y: -40, width: 720, height: 240 });
    expect(rectAround([])).toBeUndefined();
  });

  it("holds the cards whose middle is in it, and moves with the groups wholly in it", () => {
    const outer = group("outer", 0, 0, 800, 400);
    expect(
      Object.keys(
        cardsInGroup(outer, {
          in: { x: 0, y: 0 },
          half: { x: 700, y: 0 },
          edge: { x: -100, y: 0 },
        }),
      ),
    ).toEqual(["in", "edge"]);
    const inner = group("inner", 100, 100, 200, 200);
    const across = group("across", 700, 0);
    expect(groupsMovingWith(outer, [outer, inner, across])).toEqual([outer, inner]);
    expect(groupsMovingWith(inner, [outer, inner, across])).toEqual([inner]);
  });

  it("comes to the front, behind the groups wholly in it", () => {
    const outer = group("outer", 0, 0, 800, 400);
    const inner = group("inner", 100, 100, 200, 200);
    const across = group("across", 700, 0);
    const twin = { ...across, id: "twin" };

    expect(withGroupRaised([outer, inner, across], "outer")).toEqual([across, outer, inner]);
    expect(withGroupRaised([across, twin], "across")).toEqual([twin, across]);
    const groups = [across, outer, inner];
    expect(withGroupRaised(groups, "outer")).toBe(groups);
    expect(withGroupRaised(groups, "gone")).toBe(groups);
  });

  it("stacks each in front of the groups it is wholly in", () => {
    const outer = group("outer", 0, 0, 800, 400);
    const inner = group("inner", 100, 100, 200, 200);
    const across = group("across", 700, 0);

    expect(stackedGroups([inner, across, outer])).toEqual([outer, inner, across]);
    expect(stackedGroups([outer, across])).toEqual([outer, across]);
    expect(groupAt([inner, across, outer], { x: 150, y: 150 })).toBe(inner);
    expect(groupAt([inner, across, outer], { x: 750, y: 50 })).toBe(across);
    expect(groupAt([inner, across, outer], { x: 0, y: 900 })).toBeUndefined();
  });

  it("puts cards as far in front as the front group they are in", () => {
    const back = group("back", 0, 0);
    const front = group("front", 300, 0);
    const places = { behind: { x: 0, y: 0 }, both: { x: 220, y: 60 }, outside: { x: 0, y: 900 } };

    expect(cardLevels([back, front], places)).toEqual({ behind: 1, both: 2 });
    expect(cardLevels([front, back], places)).toEqual({ behind: 2, both: 2 });
  });

  it("keeps locked ones and their cards where they are", () => {
    const outer = group("outer", 0, 0, 800, 400);
    const locked = withGroupLocked(group("inner", 100, 100, 300, 200), true);
    const places = { held: { x: 120, y: 160 }, free: { x: 500, y: 160 } };

    expect(heldCards([outer, locked], places)).toEqual(new Set(["held"]));
    expect(groupsMovingWith(outer, [outer, locked])).toEqual([outer]);
    expect(withGroupLocked(locked, false)).toEqual(group("inner", 100, 100, 300, 200));
  });

  it("resizes from any side, no smaller than its name needs", () => {
    const start = group("a", 100, 100, 400, 200);
    expect(resizedGroup(start, { x: 1, y: 1 }, { x: 31, y: -39 })).toMatchObject({
      x: 100,
      y: 100,
      width: 440,
      height: 160,
    });
    expect(resizedGroup(start, { x: -1, y: 0 }, { x: 1000, y: 50 })).toMatchObject({
      x: 340,
      y: 100,
      width: 160,
      height: 200,
    });
  });

  it("keeps lanes as groups, named after them, around the same cards", () => {
    const board = fixtureBoard();
    const lanes = {
      order: ["todo", "doing"],
      of: { repo: "todo", docs: "todo", api: "doing" },
    };
    const laidOut = laidOutInLanes(
      { repo: { x: 0, y: 0 }, docs: { x: 0, y: 100 }, api: { x: 336, y: 33 } },
      lanes,
    );
    const groups = groupsFromLanes(board, "column", laidOut.lanes);
    expect(groups.map(({ name }) => name)).toEqual(["To do", "In progress"]);
    expect(groups.map((one) => Object.keys(cardsInGroup(one, laidOut.cards)))).toEqual([
      ["repo", "docs"],
      ["api"],
    ]);
  });

  it("reaches past the cards, up to a limit", () => {
    expect(reachPast([{ x: 0, y: 0 }], [group("a", -40, -5000, 300, 5100)])).toEqual({
      top: 160,
      right: 20,
      bottom: 24,
      left: 40,
    });
    expect(reachPast([{ x: 0, y: 0 }], [])).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
});
