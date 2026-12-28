import { describe, expect, it } from "vitest";
import { z } from "zod";
import { guardedArray } from "./guarded-array";

describe("guardedArray", () => {
  it("parses items as z.array does", () => {
    const schema = guardedArray(z.string().trim());

    expect(schema.parse([" a ", "b"])).toEqual(["a", "b"]);
    expect(schema.safeParse("a").error?.issues).toMatchObject([
      { code: "invalid_type", expected: "array" },
    ]);
  });

  it("stops at the first wrong item, whatever is wrong with it", () => {
    const schema = z.strictObject({ rows: guardedArray(guardedArray(z.int().positive())) });
    const wrongType = Array.from({ length: 1000 }, () => "x");
    const tooSmall = Array.from({ length: 1000 }, () => 0);

    for (const wrong of [wrongType, tooSmall]) {
      const { error } = schema.safeParse({ rows: [[1], wrong, wrong] });
      expect(error?.issues.map(({ path }) => path)).toEqual([["rows", 1, 0]]);
    }
  });

  it("keeps guarding once checks are added", () => {
    const schema = guardedArray(z.string()).min(1);

    expect(schema.safeParse([]).success).toBe(false);
    expect(schema.safeParse([1, 2, 3]).error?.issues).toHaveLength(1);
  });
});
