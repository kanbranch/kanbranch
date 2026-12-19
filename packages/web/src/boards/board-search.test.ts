import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import {
  currentMatch,
  matchesSearch,
  sameOrder,
  searchMatches,
  searchStatus,
  searchWordsOf,
  steppedMatch,
} from "./board-search";

function fixtureCard(id: string) {
  const card = fixtureBoard().cards.find((candidate) => candidate.id === id);
  if (card === undefined) {
    throw new Error(`No fixture card ${id}.`);
  }
  return card;
}

describe("searchWordsOf", () => {
  it("lowercases the words and keeps each once", () => {
    expect(searchWordsOf("  Write the  write\tDOCS ")).toEqual(["write", "the", "docs"]);
  });

  it("has no words for an empty query", () => {
    expect(searchWordsOf("   ")).toEqual([]);
  });
});

describe("matchesSearch", () => {
  it("needs every word, in the title or the description, whatever their case", () => {
    const docs = fixtureCard("docs");

    expect(matchesSearch(docs, ["write", "guide"])).toBe(true);
    expect(matchesSearch(docs, ["write", "spec"])).toBe(false);
  });

  it("finds a card by its number", () => {
    expect(matchesSearch(fixtureCard("docs"), ["#4"])).toBe(true);
    expect(matchesSearch(fixtureCard("docs"), ["#40"])).toBe(false);
  });
});

describe("searchMatches", () => {
  const shownOrder = ["repo", "docs", "launch", "api", "spec"];

  it("keeps the order the view shows the cards in", () => {
    expect(searchMatches(fixtureBoard().cards, shownOrder, ["write"])).toEqual(["docs", "spec"]);
  });

  it("leaves out cards the view doesn't show, and matches all without words", () => {
    expect(searchMatches(fixtureBoard().cards, ["spec", "gone"], ["write"])).toEqual(["spec"]);
    expect(searchMatches(fixtureBoard().cards, ["spec", "gone", "api"], [])).toEqual([
      "spec",
      "api",
    ]);
  });
});

describe("currentMatch", () => {
  it("stays on the match picked while it still matches, else goes to the first", () => {
    expect(currentMatch(["docs", "spec"], "spec")).toBe("spec");
    expect(currentMatch(["docs", "spec"], "api")).toBe("docs");
    expect(currentMatch(["docs", "spec"], undefined)).toBe("docs");
    expect(currentMatch([], "spec")).toBeUndefined();
  });
});

describe("steppedMatch", () => {
  const matches = ["docs", "spec", "api"];

  it("goes forward and back, round at either end", () => {
    expect(steppedMatch(matches, "docs", 1)).toBe("spec");
    expect(steppedMatch(matches, "api", 1)).toBe("docs");
    expect(steppedMatch(matches, "docs", -1)).toBe("api");
    expect(steppedMatch(matches, "spec", -1)).toBe("docs");
  });

  it("starts at either end from a card that isn't a match", () => {
    expect(steppedMatch(matches, undefined, 1)).toBe("docs");
    expect(steppedMatch(matches, "repo", -1)).toBe("api");
    expect(steppedMatch([], undefined, 1)).toBeUndefined();
  });
});

describe("searchStatus", () => {
  it("says which match it is on, of how many", () => {
    expect(searchStatus(["docs", "spec", "api"], "spec")).toBe("2 of 3");
    expect(searchStatus([], undefined)).toBe("No cards");
  });
});

describe("sameOrder", () => {
  it("compares ids and their order", () => {
    expect(sameOrder(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameOrder(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameOrder(["a"], ["a", "b"])).toBe(false);
  });
});
