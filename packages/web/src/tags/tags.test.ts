import type { BoardDetail } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "@/boards/board-fixture";
import {
  NO_TAG_CHANGES,
  newTagName,
  passesTagFilter,
  sameTags,
  tagFilterOf,
  tagFilterParam,
  tagIdsWith,
  tagsOf,
  withTag,
  withTagAdded,
  withTagFilter,
  withTagRemoved,
  withTagToggled,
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

  it("reads tag names from the URL whatever their case", () => {
    expect([...tagFilterOf(tags, "BUG, ui,unknown,")]).toEqual(["bug", "ui"]);
    expect(tagFilterOf(tags, "").size).toBe(0);
  });

  it("writes the names of the tags it keeps", () => {
    expect(tagFilterParam(tags, new Set(["ui", "bug"]))).toBe("bug,UI");
    expect(tagFilterParam(tags, new Set())).toBe("");
  });

  it("keeps cards with any of its tags, or every card without tags", () => {
    const board = boardWithTags({ docs: ["ui"], api: ["bug"] });
    const filter = new Set(["ui"]);

    expect(passesTagFilter(cardOf(board, "docs"), filter)).toBe(true);
    expect(passesTagFilter(cardOf(board, "api"), filter)).toBe(false);
    expect(passesTagFilter(cardOf(board, "api"), new Set())).toBe(true);
  });

  it("gives the board with only the cards it keeps", () => {
    const board = boardWithTags({ docs: ["ui"], api: ["bug", "ui"] });

    expect(withTagFilter(board, new Set(["ui"])).cards.map(({ id }) => id)).toEqual([
      "api",
      "docs",
    ]);
    expect(withTagFilter(board, new Set())).toBe(board);
  });

  it("adds and takes out tags", () => {
    const filter = withTagToggled(new Set(["bug"]), "ui", true);

    expect([...filter]).toEqual(["bug", "ui"]);
    expect([...withTagToggled(filter, "bug", false)]).toEqual(["ui"]);
  });
});
