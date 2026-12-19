import { describe, expect, it } from "vitest";
import { nextTagColor, TAG_NAME_MAX_LENGTH, tagNameProblem } from "./tags";

describe("tagNameProblem", () => {
  it("takes a short name without commas", () => {
    expect(tagNameProblem("bug")).toBeUndefined();
    expect(tagNameProblem("x".repeat(TAG_NAME_MAX_LENGTH))).toBeUndefined();
  });

  it("says what is wrong with other names", () => {
    expect(tagNameProblem("")).toBe("Give the tag a name.");
    expect(tagNameProblem("x".repeat(TAG_NAME_MAX_LENGTH + 1))).toBe("Keep it to 40 characters.");
    expect(tagNameProblem("bug, ui")).toBe("Tag names can't hold commas.");
  });
});

describe("nextTagColor", () => {
  it("starts with red, never gray", () => {
    expect(nextTagColor([])).toBe("red");
    expect(nextTagColor(["gray", "gray"])).toBe("red");
  });

  it("takes the first color the fewest tags have", () => {
    expect(nextTagColor(["red", "orange"])).toBe("yellow");
    expect(
      nextTagColor(["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"]),
    ).toBe("red");
    expect(nextTagColor(["red", "red", "orange"])).toBe("yellow");
  });
});
