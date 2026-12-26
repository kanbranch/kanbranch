import { describe, expect, it } from "vitest";
import { SendLimit } from "./send-limit";

describe("SendLimit", () => {
  it("counts each sender apart, and forgets what they sent once the window passes", () => {
    const limit = new SendLimit({ limit: 2, windowMs: 1000 });

    expect([limit.take("ada", 0), limit.take("ada", 500), limit.take("ada", 900)]).toEqual([
      true,
      true,
      false,
    ]);
    expect(limit.take("bob", 900)).toBe(true);
    expect([limit.take("ada", 1001), limit.take("ada", 1002)]).toEqual([true, false]);
  });
});
