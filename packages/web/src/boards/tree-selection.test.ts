import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { type CardNode, treeNodes } from "./tree-elements";
import {
  boxStartsFrom,
  type CardSelection,
  NOTHING_SELECTED,
  selectionAfterClick,
  withCardSelections,
  withNodesSelected,
} from "./tree-selection";

const NO_KEYS = { ctrlKey: false, metaKey: false, shiftKey: false };
const CTRL = { ...NO_KEYS, ctrlKey: true };
const SHIFT = { ...NO_KEYS, shiftKey: true };

/** "spec" over "repo", then "docs" over "api" right of them, then "launch". */
const nodes: CardNode[] = treeNodes(fixtureBoard(), {
  cards: {
    spec: { x: 0, y: 0 },
    repo: { x: 0, y: 200 },
    docs: { x: 400, y: 0 },
    api: { x: 400, y: 200 },
    launch: { x: 800, y: 100 },
  },
  routes: {},
});

const selected = (...ids: string[]): CardSelection => ({ ids: new Set(ids), anchor: ids.at(-1) });

function clicked(before: CardSelection, id: string, keys = NO_KEYS): string[] {
  return [...selectionAfterClick(before, id, keys, nodes).ids].toSorted();
}

describe("selectionAfterClick", () => {
  it("selects the card alone, also when it was one of several", () => {
    expect(clicked(selected("spec", "docs"), "docs")).toEqual(["docs"]);
  });

  it("adds a card with Ctrl or Cmd, or takes it out", () => {
    expect(clicked(selected("spec"), "docs", CTRL)).toEqual(["docs", "spec"]);
    expect(clicked(selected("spec", "docs"), "docs", { ...NO_KEYS, metaKey: true })).toEqual([
      "spec",
    ]);
  });

  it("selects the cards in the box from the last one clicked with Shift", () => {
    const first = selectionAfterClick(NOTHING_SELECTED, "spec", NO_KEYS, nodes);
    const range = selectionAfterClick(first, "api", SHIFT, nodes);
    expect([...range.ids].toSorted()).toEqual(["api", "docs", "repo", "spec"]);
    // From the same card again, not from the end of the last range.
    expect(clicked(range, "repo", SHIFT)).toEqual(["repo", "spec"]);
  });

  it("adds the box to the selection with Shift and Ctrl", () => {
    const before = { ids: new Set(["launch", "spec"]), anchor: "spec" };
    expect(clicked(before, "repo", { ...SHIFT, ctrlKey: true })).toEqual([
      "launch",
      "repo",
      "spec",
    ]);
  });

  it("starts a range at the card when there is none to start from, or it is gone", () => {
    expect(clicked(NOTHING_SELECTED, "api", SHIFT)).toEqual(["api"]);
    expect(clicked(selected("deleted"), "api", SHIFT)).toEqual(["api"]);
  });
});

describe("boxes", () => {
  it("replace the selection, or add to it with a key held", () => {
    const before = selected("spec", "docs");
    expect(boxStartsFrom(before, NO_KEYS).size).toBe(0);
    const kept = boxStartsFrom(before, SHIFT);
    const changes = [
      { id: "spec", selected: false },
      { id: "api", selected: true },
    ];
    expect([...withCardSelections(before, changes, kept).ids].toSorted()).toEqual([
      "api",
      "docs",
      "spec",
    ]);
  });
});

describe("withNodesSelected", () => {
  it("leaves the other nodes as they are, so they don't render again", () => {
    const marked = withNodesSelected(nodes, new Set(["spec"]));
    expect(marked.filter((node) => node.selected).map(({ id }) => id)).toEqual(["spec"]);
    expect(marked.filter((node) => nodes.includes(node))).toHaveLength(4);
  });
});
