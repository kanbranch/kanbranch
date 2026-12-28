import { describe, expect, it } from "vitest";
import { GrowingWait } from "./growing-wait";

const MINUTE = 60 * 1000;

/** Fails `times` times, each as soon as it may. Returns the waits asked for in between. */
function fail(waits: GrowingWait, key: string, times: number): number[] {
  const asked: number[] = [];
  let now = 0;
  while (asked.length < times) {
    expect(waits.try(key, now)).toBeUndefined();
    // Asks without trying, as a wait doesn't count; the first ones have none.
    const wait = asked.length < 4 ? 0 : (waits.try(key, now) ?? 0);
    asked.push(wait / 1000);
    now += wait;
  }
  return asked;
}

describe("GrowingWait", () => {
  it("lets a few failures pass, then asks for longer and longer waits, up to 5 minutes", () => {
    expect(fail(new GrowingWait(), "ada", 12)).toEqual([
      0, 0, 0, 0, 5, 10, 20, 40, 80, 160, 300, 300,
    ]);
  });

  it("counts each key apart, and starts over after a success or an hour", () => {
    const waits = new GrowingWait();
    fail(waits, "ada", 5);
    expect(waits.try("ada", 0)).toBe(5000);
    expect(waits.try("bob", 0)).toBeUndefined();

    waits.succeed("ada");
    expect(waits.try("ada", 0)).toBeUndefined();

    fail(waits, "cy", 5);
    expect(waits.try("cy", 61 * MINUTE)).toBeUndefined();
    expect(waits.try("cy", 61 * MINUTE)).toBeUndefined();
  });

  it("counts tries sent at once", () => {
    const waits = new GrowingWait();
    const answers = Array.from({ length: 100 }, () => waits.try("ada", 0));
    expect(answers.filter((wait) => wait === undefined)).toHaveLength(5);
  });
});
