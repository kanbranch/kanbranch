import { ApiError } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import {
  graphOf,
  judgeLink,
  linkErrorMessage,
  refusalOf,
  withDependency,
  withoutDependency,
} from "./dependency-edits";

function lockedIds(board: ReturnType<typeof fixtureBoard>): string[] {
  return board.cards.filter((card) => card.locked).map((card) => card.id);
}

describe("judgeLink", () => {
  const graph = graphOf(fixtureBoard());

  it("allows a dependency that keeps the graph acyclic", () => {
    expect(judgeLink(graph, { prerequisiteId: "repo", dependentId: "docs" })).toEqual({
      kind: "allowed",
    });
  });

  it("flags a dependency that already exists", () => {
    expect(judgeLink(graph, { prerequisiteId: "spec", dependentId: "api" })).toEqual({
      kind: "exists",
    });
  });

  it("refuses a dependency that closes a loop, with the shortest loop", () => {
    expect(judgeLink(graph, { prerequisiteId: "launch", dependentId: "spec" })).toEqual({
      kind: "cycle",
      cycle: ["launch", "spec", "api", "launch"],
    });
  });

  it("refuses a card requiring itself", () => {
    expect(judgeLink(graph, { prerequisiteId: "docs", dependentId: "docs" })).toEqual({
      kind: "cycle",
      cycle: ["docs", "docs"],
    });
  });
});

describe("refusalOf", () => {
  const board = fixtureBoard();
  const graph = graphOf(board);

  function refusal(prerequisiteId: string, dependentId: string): string | undefined {
    const dependency = { prerequisiteId, dependentId };
    return refusalOf(board, dependency, judgeLink(graph, dependency));
  }

  it("names the cards around a loop by title", () => {
    expect(refusal("launch", "spec")).toBe(
      'That would close a loop: "Launch" → "Write the spec" → "Build the API" → "Launch".',
    );
  });

  it("explains duplicates and self-references", () => {
    expect(refusal("spec", "api")).toBe('"Build the API" already requires "Write the spec".');
    expect(refusal("docs", "docs")).toBe("A card can't require itself.");
  });

  it("has nothing to say about an allowed dependency", () => {
    expect(refusal("repo", "docs")).toBeUndefined();
  });
});

describe("withDependency", () => {
  it("adds the dependency and locks a card whose default rule now waits on it", () => {
    const board = withDependency(fixtureBoard(), { prerequisiteId: "repo", dependentId: "docs" });

    expect(board.dependencies).toContainEqual({ prerequisiteId: "repo", dependentId: "docs" });
    expect(lockedIds(board)).toEqual(["api", "docs", "launch"]);
  });

  it("leaves the board alone when the dependency exists", () => {
    const board = fixtureBoard();
    expect(withDependency(board, { prerequisiteId: "spec", dependentId: "api" })).toBe(board);
  });
});

describe("withoutDependency", () => {
  it("removes the dependency and unlocks a card that only waited on it", () => {
    const board = withoutDependency(fixtureBoard(), { prerequisiteId: "repo", dependentId: "api" });

    expect(board.dependencies).not.toContainEqual({ prerequisiteId: "repo", dependentId: "api" });
    expect(lockedIds(board)).toEqual(["launch"]);
  });

  it("takes the prerequisite out of the dependent's rule, as the API does", () => {
    const board = withoutDependency(fixtureBoard(), {
      prerequisiteId: "docs",
      dependentId: "launch",
    });

    const launch = board.cards.find((card) => card.id === "launch");
    expect(launch?.unlockCondition).toEqual({
      type: "any",
      conditions: [{ type: "cardDone", card: "api" }],
    });
    expect(launch?.locked).toBe(true);
  });
});

describe("linkErrorMessage", () => {
  const conflict = { type: "/problems/dependency-cycle", title: "Conflict", status: 409 };

  it("tells a loop the API found by card titles, not ids", () => {
    const error = new ApiError(409, { ...conflict, cycle: ["docs", "launch", "docs"] });

    expect(linkErrorMessage(fixtureBoard(), error)).toBe(
      'That would close a loop: "Write the docs" → "Launch" → "Write the docs".',
    );
  });

  it("gives any other failure as it is worded", () => {
    expect(linkErrorMessage(fixtureBoard(), new Error("Failed to fetch"))).toBe("Failed to fetch");
  });
});
