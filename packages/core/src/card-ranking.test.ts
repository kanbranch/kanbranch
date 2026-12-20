import { describe, expect, it } from "vitest";
import { type CardRating, rankByRating, ratingOn } from "./card-ranking";

const PRIORITIES = ["Low", "Medium", "High", "Urgent"];
const COMPLEXITIES = ["XS", "S", "M", "L", "XL"];

/** A card named `name`, rated with these levels' names, or left without. */
function rated(name: string, priority?: string, complexity?: string): [string, CardRating] {
  const place = (levels: string[], level: string) => ({
    index: levels.indexOf(level),
    count: levels.length,
  });
  return [
    name,
    {
      ...(priority && { priority: place(PRIORITIES, priority) }),
      ...(complexity && { complexity: place(COMPLEXITIES, complexity) }),
    },
  ];
}

function names(cards: readonly [string, CardRating][]): string[] {
  return cards.map(([name]) => name);
}

const CARDS = [
  rated("plain"),
  rated("quick fix", "High", "XS"),
  rated("rewrite", "Urgent", "XL"),
  rated("chore", "Low", "S"),
  rated("unsized", "Urgent"),
  rated("big idea", "Medium", "L"),
];

const ratingOf = ([, rating]: [string, CardRating]) => rating;

describe("rankByRating", () => {
  it("ranks by priority either way, cards without one last", () => {
    expect(names(rankByRating(CARDS, "priority", "desc", ratingOf))).toEqual([
      "rewrite",
      "unsized",
      "quick fix",
      "big idea",
      "chore",
      "plain",
    ]);
    expect(names(rankByRating(CARDS, "priority", "asc", ratingOf))).toEqual([
      "chore",
      "big idea",
      "quick fix",
      "rewrite",
      "unsized",
      "plain",
    ]);
  });

  it("ranks by complexity, cards without one last", () => {
    expect(names(rankByRating(CARDS, "complexity", "asc", ratingOf))).toEqual([
      "quick fix",
      "chore",
      "big idea",
      "rewrite",
      "plain",
      "unsized",
    ]);
  });

  it("ranks by the priority's share of its scale minus the complexity's", () => {
    // High and XS: 3/4 - 1/5. Urgent and XL: 0. Low and S: 1/4 - 2/5. Medium and L: 2/4 - 4/5.
    expect(names(rankByRating(CARDS, "score", "desc", ratingOf))).toEqual([
      "quick fix",
      "rewrite",
      "chore",
      "big idea",
      "plain",
      "unsized",
    ]);
  });

  it("gives ties of score to the higher priority", () => {
    const twoLevels = (index: number) => ({ index, count: 2 });
    const cards: [string, CardRating][] = [
      ["low and small", { priority: twoLevels(0), complexity: twoLevels(0) }],
      ["high and large", { priority: twoLevels(1), complexity: twoLevels(1) }],
    ];

    expect(names(rankByRating(cards, "score", "desc", ratingOf))).toEqual([
      "high and large",
      "low and small",
    ]);
  });

  it("keeps the order of cards that rank the same", () => {
    const cards = [rated("first", "High"), rated("second", "High"), rated("third", "High")];
    expect(names(rankByRating(cards, "priority", "desc", ratingOf))).toEqual([
      "first",
      "second",
      "third",
    ]);
  });
});

describe("ratingOn", () => {
  const scales = {
    priority: { levels: PRIORITIES.map((id) => ({ id })) },
    complexity: { levels: COMPLEXITIES.map((id) => ({ id })) },
  };

  it("places each level on its scale, leaving out none and levels the scale lacks", () => {
    expect(ratingOn(scales, { priority: "High", complexity: "XS" })).toEqual({
      priority: { index: 2, count: 4 },
      complexity: { index: 0, count: 5 },
    });
    expect(ratingOn(scales, { priority: null, complexity: "gone" })).toEqual({});
  });
});
