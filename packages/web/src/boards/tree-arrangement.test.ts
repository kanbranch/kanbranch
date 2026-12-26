import { describe, expect, it } from "vitest";
import {
  AUTOMATIC_ARRANGEMENTS,
  arrangementFromStorage,
  arrangementText,
  CUSTOM_ARRANGEMENT,
  LINKS_ORDER,
  storedArrangement,
  type TreeArrangement,
  withOrder,
  withView,
} from "./tree-arrangement";

describe("storedArrangement", () => {
  it("keeps each arrangement, with its order when it isn't by links", () => {
    const byTagNewestFirst: TreeArrangement = {
      kind: "lanes",
      by: "tag",
      order: { key: "created", order: "desc" },
    };

    expect(AUTOMATIC_ARRANGEMENTS.map(storedArrangement)).toEqual([
      "links",
      "lanes-by-column",
      "lanes-by-category",
      "lanes-by-tag",
      "lanes-by-priority",
      "lanes-by-complexity",
    ]);
    expect(storedArrangement(CUSTOM_ARRANGEMENT)).toBe("custom");
    expect(storedArrangement(byTagNewestFirst)).toBe("lanes-by-tag:created-desc");
    for (const arrangement of [CUSTOM_ARRANGEMENT, ...AUTOMATIC_ARRANGEMENTS, byTagNewestFirst]) {
      expect(arrangementFromStorage(storedArrangement(arrangement))).toEqual(arrangement);
    }
  });

  it("keeps whether the cards without links are a list", () => {
    const byLinks = withView({ kind: "links", order: LINKS_ORDER }, "list");
    const newestFirst = withOrder(byLinks, { key: "created", order: "desc" });

    expect(storedArrangement(byLinks)).toBe("links:list");
    expect(storedArrangement(newestFirst)).toBe("links:created-desc:list");
    expect(arrangementText(newestFirst)).toBe("By links, creation date, descending, list");
    for (const arrangement of [byLinks, newestFirst]) {
      expect(arrangementFromStorage(storedArrangement(arrangement))).toEqual(arrangement);
    }
    expect(withView(byLinks, "grid")).toEqual({ kind: "links", order: LINKS_ORDER });
    expect(withView(CUSTOM_ARRANGEMENT, "list")).toEqual(CUSTOM_ARRANGEMENT);
  });

  it("reads anything else as the viewer's own arrangement, or as by links", () => {
    expect(arrangementFromStorage(null)).toEqual(CUSTOM_ARRANGEMENT);
    expect(arrangementFromStorage("sideways")).toEqual(CUSTOM_ARRANGEMENT);
    expect(arrangementFromStorage("links:height-up")).toEqual({
      kind: "links",
      order: LINKS_ORDER,
    });
  });
});

describe("withOrder", () => {
  it("orders automatic arrangements, and leaves the viewer's own as it is", () => {
    const byScore = { key: "score", order: "asc" } as const;

    expect(withOrder({ kind: "links", order: LINKS_ORDER }, byScore)).toEqual({
      kind: "links",
      order: byScore,
    });
    expect(withOrder(CUSTOM_ARRANGEMENT, byScore)).toEqual(CUSTOM_ARRANGEMENT);
  });
});

describe("arrangementText", () => {
  it("names an arrangement, with its order when it isn't by links", () => {
    expect(arrangementText({ kind: "lanes", by: "priority", order: LINKS_ORDER })).toBe(
      "Lanes by priority",
    );
    expect(arrangementText({ kind: "links", order: { key: "modified", order: "asc" } })).toBe(
      "By links, modification date, ascending",
    );
  });
});
