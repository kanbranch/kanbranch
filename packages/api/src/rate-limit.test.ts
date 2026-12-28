import { describe, expect, it } from "vitest";
import { RateLimit } from "./rate-limit";

describe("RateLimit", () => {
  it("counts each person apart, and forgets what they did once the window passes", () => {
    const limit = new RateLimit({ limit: 2, windowMs: 1000 });

    expect([limit.take("ada", 0), limit.take("ada", 500), limit.take("ada", 900)]).toEqual([
      true,
      true,
      false,
    ]);
    expect(limit.take("bob", 900)).toBe(true);
    expect([limit.take("ada", 1001), limit.take("ada", 1002)]).toEqual([true, false]);
  });
});
