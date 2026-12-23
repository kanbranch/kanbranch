import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import {
  cardsIn,
  fadesHiddenCards,
  hiddenColumnIdsOf,
  hiddenColumnsLabel,
  hiddenOf,
  leftOutColumns,
  storedHiddenColumns,
  withColumnHidden,
  withoutColumns,
} from "./hidden-columns";

describe("hidden columns as the account keeps them", () => {
  it("reads a list of ids, and nothing from anything else", () => {
    expect(hiddenColumnIdsOf('["done","archive"]')).toEqual(["done", "archive"]);
    expect(hiddenColumnIdsOf('["done",3]')).toEqual(["done"]);
    expect(hiddenColumnIdsOf('{"done":true}')).toEqual([]);
    expect(hiddenColumnIdsOf("not JSON")).toEqual([]);
    expect(hiddenColumnIdsOf(null)).toEqual([]);
  });

  it("writes them the same whatever their order", () => {
    expect(storedHiddenColumns(new Set(["done", "archive"]))).toBe('["archive","done"]');
  });

  it("forgets columns deleted since", () => {
    const { columns } = fixtureBoard();

    expect([...hiddenOf(columns, ["done", "deleted"])]).toEqual(["done"]);
  });

  it("hides and shows one column at a time", () => {
    const hidden = withColumnHidden(new Set(["done"]), "archive", true);

    expect([...hidden]).toEqual(["done", "archive"]);
    expect([...withColumnHidden(hidden, "done", false)]).toEqual(["archive"]);
  });
});

describe("how the tree shows hidden columns' cards", () => {
  const hidden = new Set(["done"]);

  it("fades them, or leaves them out", () => {
    expect(fadesHiddenCards({ ids: hidden, look: "faint" })).toBe(true);
    expect([...leftOutColumns({ ids: hidden, look: "faint" })]).toEqual([]);
    expect(fadesHiddenCards({ ids: hidden, look: "gone" })).toBe(false);
    expect([...leftOutColumns({ ids: hidden, look: "gone" })]).toEqual(["done"]);
    expect(fadesHiddenCards({ ids: new Set(), look: "faint" })).toBe(false);
  });

  it("leaves out their cards with their links", () => {
    const board = fixtureBoard();
    const shown = withoutColumns(board, hidden);

    expect(cardsIn(board, hidden).map(({ id }) => id)).toEqual(["spec"]);
    expect(shown.cards.map(({ id }) => id)).toEqual(["api", "repo", "docs", "launch"]);
    expect(shown.dependencies).toEqual([
      { prerequisiteId: "repo", dependentId: "api" },
      { prerequisiteId: "docs", dependentId: "launch" },
      { prerequisiteId: "api", dependentId: "launch" },
    ]);
    expect(withoutColumns(board, new Set())).toBe(board);
  });

  it("says how many columns the tree hides", () => {
    expect(hiddenColumnsLabel(new Set())).toBe("Hide columns in the tree");
    expect(hiddenColumnsLabel(hidden)).toBe("1 column hidden in the tree");
    expect(hiddenColumnsLabel(new Set(["done", "archive"]))).toBe("2 columns hidden in the tree");
  });
});
