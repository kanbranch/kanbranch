import type { BoardDetail } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "@/boards/board-fixture";
import {
  isTagFiltering,
  NO_TAG_CHANGES,
  NO_TAG_FILTER,
  newTagName,
  passesTagFilter,
  sameTags,
  type TagFilter,
  tagFilterLabel,
  tagFilterOf,
  tagFilterParams,
  tagFilterStateOf,
  tagIdsWith,
  tagsMatching,
  tagsOf,
  withTag,
  withTagAdded,
  withTagFilter,
  withTagFilterState,
  withTagRemoved,
} from "./tags";

function boardWithTags(tagIdsByCard: Record<string, string[]>): BoardDetail {
  const board = fixtureBoard();
  return {
    ...board,
    cards: board.cards.map((card) => ({ ...card, tagIds: tagIdsByCard[card.id] ?? [] })),
  };
}

function cardOf(board: BoardDetail, id: string) {
  const card = board.cards.find((each) => each.id === id);
  if (card === undefined) {
    throw new Error(`No card ${id} on the board`);
  }
  return card;
}

describe("tagsOf", () => {
  it("gives the card's tags in the board's order", () => {
    const board = boardWithTags({ docs: ["ui", "bug"] });

    expect(tagsOf(board, cardOf(board, "docs")).map(({ name }) => name)).toEqual(["bug", "UI"]);
    expect(tagsOf(board, cardOf(board, "spec"))).toEqual([]);
  });
});

describe("tag changes", () => {
  it("adds and removes tags over the card's own", () => {
    const board = boardWithTags({ docs: ["bug"] });
    const docs = cardOf(board, "docs");
    const changes = withTagRemoved(withTagAdded(NO_TAG_CHANGES, "ui"), "bug");

    expect(tagIdsWith(board, docs, changes)).toEqual(["ui"]);
    expect(tagIdsWith(board, docs, withTagAdded(changes, "bug"))).toEqual(["bug", "ui"]);
  });

  it("keeps tags others added meanwhile and drops deleted ones", () => {
    const board = boardWithTags({ docs: ["bug"] });
    const changes = withTagAdded(NO_TAG_CHANGES, "gone");

    expect(tagIdsWith(board, cardOf(board, "docs"), changes)).toEqual(["bug"]);
  });

  it("compares tags whatever their order", () => {
    expect(sameTags(["bug", "ui"], ["ui", "bug"])).toBe(true);
    expect(sameTags(["bug"], ["bug", "ui"])).toBe(false);
  });
});

describe("newTagName", () => {
  const { tags } = fixtureBoard();

  it("gives the trimmed name of a tag nobody has", () => {
    expect(newTagName("  docs ", tags)).toBe("docs");
  });

  it("gives nothing for names taken, whatever their case, or invalid", () => {
    expect(newTagName("ui", tags)).toBeUndefined();
    expect(newTagName("   ", tags)).toBeUndefined();
    expect(newTagName("a,b", tags)).toBeUndefined();
  });
});

describe("withTag", () => {
  it("puts a new tag among the board's by name", () => {
    const board = withTag(fixtureBoard(), { id: "copy", name: "Copy", color: "green" });

    expect(board.tags.map(({ name }) => name)).toEqual(["bug", "Copy", "UI"]);
  });

  it("replaces a tag it already has", () => {
    const board = withTag(fixtureBoard(), { id: "bug", name: "bug", color: "orange" });

    expect(board.tags).toHaveLength(2);
    expect(board.tags[0]?.color).toBe("orange");
  });
});

describe("tag filter", () => {
  const { tags } = fixtureBoard();

  function filterOf(kept: string[], hidden: string[] = []): TagFilter {
    return { kept: new Set(kept), hidden: new Set(hidden) };
  }

  it("reads tag names from the URL whatever their case", () => {
    const filter = tagFilterOf(tags, { tags: "BUG, ui,unknown,", withoutTags: "" });

    expect([...filter.kept]).toEqual(["bug", "ui"]);
    expect(filter.hidden.size).toBe(0);
    expect(isTagFiltering(tagFilterOf(tags, { tags: "", withoutTags: "" }))).toBe(false);
  });

  it("hides a tag the URL both keeps and hides", () => {
    const filter = tagFilterOf(tags, { tags: "bug,ui", withoutTags: "Ui" });

    expect([...filter.kept]).toEqual(["bug"]);
    expect([...filter.hidden]).toEqual(["ui"]);
  });

  it("writes the names of the tags it keeps and hides", () => {
    expect(tagFilterParams(tags, filterOf(["ui", "bug"]))).toEqual({
      tags: "bug,UI",
      withoutTags: "",
    });
    expect(tagFilterParams(tags, filterOf([], ["ui"]))).toEqual({ tags: "", withoutTags: "UI" });
  });

  it("keeps cards with any of its kept tags, or every card while it keeps none", () => {
    const board = boardWithTags({ docs: ["ui"], api: ["bug"] });

    expect(passesTagFilter(cardOf(board, "docs"), filterOf(["ui"]))).toBe(true);
    expect(passesTagFilter(cardOf(board, "api"), filterOf(["ui"]))).toBe(false);
    expect(passesTagFilter(cardOf(board, "api"), NO_TAG_FILTER)).toBe(true);
  });

  it("leaves out cards with any of its hidden tags", () => {
    const board = boardWithTags({ docs: ["ui"], api: ["bug", "ui"] });

    expect(passesTagFilter(cardOf(board, "docs"), filterOf([], ["bug"]))).toBe(true);
    expect(passesTagFilter(cardOf(board, "api"), filterOf([], ["bug"]))).toBe(false);
    expect(passesTagFilter(cardOf(board, "api"), filterOf(["ui"], ["bug"]))).toBe(false);
  });

  it("gives the board with only the cards it shows", () => {
    const board = boardWithTags({ docs: ["ui"], api: ["bug", "ui"] });

    expect(withTagFilter(board, filterOf(["ui"])).cards.map(({ id }) => id)).toEqual([
      "api",
      "docs",
    ]);
    expect(withTagFilter(board, filterOf([], ["ui"])).cards).toHaveLength(3);
    expect(withTagFilter(board, NO_TAG_FILTER)).toBe(board);
  });

  it("keeps, hides and lets go of a tag", () => {
    const kept = withTagFilterState(filterOf(["bug"]), "ui", "kept");
    expect(tagFilterStateOf(kept, "ui")).toBe("kept");

    const hidden = withTagFilterState(kept, "bug", "hidden");
    expect([...hidden.kept]).toEqual(["ui"]);
    expect(tagFilterStateOf(hidden, "bug")).toBe("hidden");

    expect(
      isTagFiltering(withTagFilterState(withTagFilterState(hidden, "bug", "none"), "ui", "none")),
    ).toBe(false);
  });

  it("says what it does, kept tags first", () => {
    expect(tagFilterLabel(tags, filterOf(["ui"], ["bug"]))).toBe("Filter by tag: UI, not bug");
    expect(tagFilterLabel(tags, NO_TAG_FILTER)).toBe("Filter by tag");
  });

  it("finds tags by part of their name, whatever its case", () => {
    expect(tagsMatching(tags, " u ").map(({ name }) => name)).toEqual(["bug", "UI"]);
    expect(tagsMatching(tags, "BU").map(({ name }) => name)).toEqual(["bug"]);
    expect(tagsMatching(tags, "")).toHaveLength(2);
  });
});
