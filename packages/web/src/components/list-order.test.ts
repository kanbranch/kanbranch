import { describe, expect, it } from "vitest";
import {
  DEFAULT_SORT,
  idsFromStorage,
  type Listed,
  orderAfterDrag,
  pinnedFirst,
  sortFromStorage,
  sortItems,
  storedIds,
  storedSort,
} from "./list-order";

function item(name: string, createdAt: string, lastActivityAt: string): Listed {
  return { id: name.toLowerCase(), name, createdAt, lastActivityAt };
}

const ACME = item("Acme", "2026-01-01T00:00:00.000Z", "2026-03-01T00:00:00.000Z");
const LABS = item("labs", "2026-02-01T00:00:00.000Z", "2026-02-15T00:00:00.000Z");
const ZETA = item("Zeta", "2026-03-01T00:00:00.000Z", "2026-03-01T00:00:00.000Z");
const ALL = [LABS, ZETA, ACME];

const names = (items: Listed[]) => items.map(({ name }) => name);

describe("sortItems", () => {
  it("puts the latest change first by default", () => {
    expect(names(sortItems(ALL, DEFAULT_SORT))).toEqual(["Acme", "Zeta", "labs"]);
  });

  it("orders by creation either way", () => {
    expect(names(sortItems(ALL, { key: "created", order: "asc" }))).toEqual([
      "Acme",
      "labs",
      "Zeta",
    ]);
    expect(names(sortItems(ALL, { key: "created", order: "desc" }))).toEqual([
      "Zeta",
      "labs",
      "Acme",
    ]);
  });

  it("orders names alphabetically, whatever their case", () => {
    expect(names(sortItems(ALL, { key: "name", order: "asc" }))).toEqual(["Acme", "labs", "Zeta"]);
    expect(names(sortItems(ALL, { key: "name", order: "desc" }))).toEqual(["Zeta", "labs", "Acme"]);
  });

  it("breaks ties between dates by name", () => {
    expect(names(sortItems([ZETA, ACME], { key: "modified", order: "asc" }))).toEqual([
      "Acme",
      "Zeta",
    ]);
  });

  it("follows the viewer's own order, whatever the direction", () => {
    const manualOrder = ["zeta", "acme", "labs"];
    for (const order of ["asc", "desc"] as const) {
      expect(names(sortItems(ALL, { key: "manual", order }, manualOrder))).toEqual([
        "Zeta",
        "Acme",
        "labs",
      ]);
    }
  });

  it("puts items missing from the viewer's own order last, in the default order", () => {
    const sort = { key: "manual", order: "desc" } as const;
    expect(names(sortItems(ALL, sort, ["gone", "labs"]))).toEqual(["labs", "Acme", "Zeta"]);
    expect(names(sortItems(ALL, sort))).toEqual(["Acme", "Zeta", "labs"]);
  });

  it("leaves the list it was given as it was", () => {
    const list = [LABS, ACME];
    sortItems(list, { key: "name", order: "asc" });
    expect(list).toEqual([LABS, ACME]);
  });
});

describe("pinnedFirst", () => {
  it("moves the pinned items to the top, keeping the order of both", () => {
    expect(names(pinnedFirst(ALL, ["acme", "zeta", "gone"]))).toEqual(["Zeta", "Acme", "labs"]);
    expect(pinnedFirst(ALL, [])).toEqual(ALL);
  });
});

describe("orderAfterDrag", () => {
  const ids = ["a", "b", "c", "d"];

  it("moves the dragged item to where it was dropped", () => {
    expect(orderAfterDrag(ids, ids, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(orderAfterDrag(ids, ids, 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("keeps the places of those a search left out", () => {
    expect(orderAfterDrag(ids, ["a", "c", "d"], 0, 2)).toEqual(["c", "b", "d", "a"]);
  });
});

describe("storing ids", () => {
  it("reads back what it wrote", () => {
    expect(idsFromStorage(storedIds(["a", "b"]))).toEqual(["a", "b"]);
    expect(idsFromStorage(storedIds([]))).toEqual([]);
  });

  it("starts empty", () => {
    expect(idsFromStorage(null)).toEqual([]);
  });
});

describe("storing a sort", () => {
  it("reads back what it wrote", () => {
    const sort = { key: "name", order: "asc" } as const;
    expect(sortFromStorage(storedSort(sort))).toEqual(sort);
  });

  it("falls back to the default for anything else", () => {
    expect(sortFromStorage(null)).toEqual(DEFAULT_SORT);
    expect(sortFromStorage("size-desc")).toEqual(DEFAULT_SORT);
    expect(sortFromStorage("name-up")).toEqual(DEFAULT_SORT);
  });
});
