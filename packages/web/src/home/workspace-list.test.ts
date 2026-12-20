import type { Workspace } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { filterWorkspaces } from "./workspace-list";

function workspace(name: string, createdAt: string, lastActivityAt: string): Workspace {
  return {
    id: name.toLowerCase(),
    name,
    description: "",
    role: "owner",
    createdAt,
    updatedAt: createdAt,
    lastActivityAt,
    newBoardColumns: [],
  };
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
