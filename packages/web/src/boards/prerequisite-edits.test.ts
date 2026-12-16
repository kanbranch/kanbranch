import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { withDependency, withoutDependency } from "./dependency-edits";
import {
  NO_PREREQUISITE_CHANGES,
  prerequisiteIdsWith,
  prerequisiteOptions,
  unsavedPrerequisites,
  withAdded,
  withRemoved,
} from "./prerequisite-edits";

describe("prerequisite changes", () => {
  it("adds and removes cards over the ones on the board, in the board's order", () => {
    const changes = withRemoved(withAdded(NO_PREREQUISITE_CHANGES, "repo"), "docs");

    expect(prerequisiteIdsWith(fixtureBoard(), "launch", changes)).toEqual(["api", "repo"]);
    expect(unsavedPrerequisites(fixtureBoard(), "launch", changes)).toEqual({
      added: ["repo"],
      removed: ["docs"],
    });
  });

  it("has nothing to save once a change is undone", () => {
    const added = withRemoved(withAdded(NO_PREREQUISITE_CHANGES, "repo"), "repo");
    const removed = withAdded(withRemoved(NO_PREREQUISITE_CHANGES, "docs"), "docs");

    expect(unsavedPrerequisites(fixtureBoard(), "launch", added)).toEqual(NO_PREREQUISITE_CHANGES);
    expect(unsavedPrerequisites(fixtureBoard(), "launch", removed)).toEqual(
      NO_PREREQUISITE_CHANGES,
    );
  });

  it("keeps what others link meanwhile, and skips what they already did", () => {
    const changes = withRemoved(withAdded(NO_PREREQUISITE_CHANGES, "repo"), "docs");
    const linked = { prerequisiteId: "repo", dependentId: "launch" };
    const unlinked = { prerequisiteId: "docs", dependentId: "launch" };
    const byOthers = { prerequisiteId: "spec", dependentId: "launch" };
    const board = [linked, byOthers].reduce(
      withDependency,
      withoutDependency(fixtureBoard(), unlinked),
    );

    expect(prerequisiteIdsWith(board, "launch", changes)).toEqual(["spec", "api", "repo"]);
    expect(unsavedPrerequisites(board, "launch", changes)).toEqual(NO_PREREQUISITE_CHANGES);
  });

  it("drops a card that was deleted after it was added", () => {
    const changes = withAdded(NO_PREREQUISITE_CHANGES, "deleted");

    expect(prerequisiteIdsWith(fixtureBoard(), "docs", changes)).toEqual(["spec"]);
    expect(unsavedPrerequisites(fixtureBoard(), "docs", changes)).toEqual(NO_PREREQUISITE_CHANGES);
  });
});

describe("prerequisiteOptions", () => {
  function optionsFor(cardId: string, prerequisiteIds: string[]): [string, boolean][] {
    return prerequisiteOptions(fixtureBoard(), cardId, prerequisiteIds).map(
      ({ placed, closesLoop }) => [placed.card.id, closesLoop],
    );
  }

  it("offers the other cards, with those that would close a loop last", () => {
    expect(optionsFor("repo", [])).toEqual([
      ["spec", false],
      ["docs", false],
      ["api", true],
      ["launch", true],
    ]);
  });

  it("leaves out the prerequisites the form has, and offers removed ones again", () => {
    expect(optionsFor("launch", ["docs"])).toEqual([
      ["spec", false],
      ["api", false],
      ["repo", false],
    ]);
  });
});
