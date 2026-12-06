import { describe, expect, it } from "vitest";
import { safeRedirect } from "./redirect";

describe("safeRedirect", () => {
  it("keeps paths in the app, with their query", () => {
    expect(safeRedirect("/boards/b1/tree")).toBe("/boards/b1/tree");
    expect(safeRedirect("/?tab=2")).toBe("/?tab=2");
  });

  it("sends anything else home", () => {
    for (const target of [
      undefined,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
    ]) {
      expect(safeRedirect(target)).toBe("/");
    }
  });
});
