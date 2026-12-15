import type { Workspace } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SORT,
  filterWorkspaces,
  idsFromStorage,
  orderAfterDrag,
  pinnedFirst,
  sortFromStorage,
  sortWorkspaces,
  storedIds,
  storedSort,
} from "./workspace-list";

function workspace(name: string, createdAt: string, updatedAt: string): Workspace {
  return { id: name.toLowerCase(), name, role: "owner", createdAt, updatedAt };
}

const ACME = workspace("Acme", "2026-01-01T00:00:00.000Z", "2026-03-01T00:00:00.000Z");
const LABS = workspace("labs", "2026-02-01T00:00:00.000Z", "2026-02-15T00:00:00.000Z");
const ZETA = workspace("Zeta", "2026-03-01T00:00:00.000Z", "2026-03-01T00:00:00.000Z");
const ALL = [LABS, ZETA, ACME];

const BOARDS: Record<string, { name: string }[]> = {
  acme: [{ name: "Launch plan" }],
  labs: [{ name: "Research" }, { name: "Hiring" }],
};
const boardsOf = (id: string) => BOARDS[id];

const names = (workspaces: Workspace[]) => workspaces.map(({ name }) => name);

describe("filterWorkspaces", () => {
  it("keeps every workspace for an empty or blank query", () => {
    expect(filterWorkspaces(ALL, boardsOf, "")).toEqual(ALL);
    expect(filterWorkspaces(ALL, boardsOf, "  ")).toEqual(ALL);
  });

  it("matches workspace names, ignoring case", () => {
    expect(names(filterWorkspaces(ALL, boardsOf, "LAB"))).toEqual(["labs"]);
    expect(names(filterWorkspaces(ALL, boardsOf, "zE"))).toEqual(["Zeta"]);
  });

  it("keeps the order it was given", () => {
    expect(names(filterWorkspaces(ALL, boardsOf, "a"))).toEqual(["labs", "Zeta", "Acme"]);
  });

  it("matches the names of a workspace's boards", () => {
    expect(names(filterWorkspaces(ALL, boardsOf, "hiring"))).toEqual(["labs"]);
    expect(names(filterWorkspaces(ALL, boardsOf, "plan "))).toEqual(["Acme"]);
  });

  it("matches by name alone while boards are loading", () => {
    expect(filterWorkspaces(ALL, () => undefined, "launch")).toEqual([]);
  });
});

describe("sortWorkspaces", () => {
  it("puts the latest change first by default", () => {
    expect(names(sortWorkspaces(ALL, DEFAULT_SORT))).toEqual(["Acme", "Zeta", "labs"]);
  });

  it("orders by creation either way", () => {
    expect(names(sortWorkspaces(ALL, { key: "created", order: "asc" }))).toEqual([
      "Acme",
      "labs",
      "Zeta",
    ]);
    expect(names(sortWorkspaces(ALL, { key: "created", order: "desc" }))).toEqual([
      "Zeta",
      "labs",
      "Acme",
    ]);
  });

  it("orders names alphabetically, whatever their case", () => {
    expect(names(sortWorkspaces(ALL, { key: "name", order: "asc" }))).toEqual([
      "Acme",
      "labs",
      "Zeta",
    ]);
    expect(names(sortWorkspaces(ALL, { key: "name", order: "desc" }))).toEqual([
      "Zeta",
      "labs",
      "Acme",
    ]);
  });

  it("breaks ties between dates by name", () => {
    expect(names(sortWorkspaces([ZETA, ACME], { key: "modified", order: "asc" }))).toEqual([
      "Acme",
      "Zeta",
    ]);
  });

  it("follows the viewer's own order, whatever the direction", () => {
    const manualOrder = ["zeta", "acme", "labs"];
    for (const order of ["asc", "desc"] as const) {
      expect(names(sortWorkspaces(ALL, { key: "manual", order }, manualOrder))).toEqual([
        "Zeta",
        "Acme",
        "labs",
      ]);
    }
  });

  it("puts workspaces missing from the viewer's own order last, in the default order", () => {
    const sort = { key: "manual", order: "desc" } as const;
    expect(names(sortWorkspaces(ALL, sort, ["gone", "labs"]))).toEqual(["labs", "Acme", "Zeta"]);
    expect(names(sortWorkspaces(ALL, sort))).toEqual(["Acme", "Zeta", "labs"]);
  });

  it("leaves the list it was given as it was", () => {
    const list = [LABS, ACME];
    sortWorkspaces(list, { key: "name", order: "asc" });
    expect(list).toEqual([LABS, ACME]);
  });
});

describe("pinnedFirst", () => {
  it("moves the pinned workspaces to the top, keeping the order of both", () => {
    expect(names(pinnedFirst(ALL, ["acme", "zeta", "gone"]))).toEqual(["Zeta", "Acme", "labs"]);
    expect(pinnedFirst(ALL, [])).toEqual(ALL);
  });
});

describe("orderAfterDrag", () => {
  const ids = ["a", "b", "c", "d"];

  it("moves the dragged workspace to where it was dropped", () => {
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
