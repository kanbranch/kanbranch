import { describe, expect, it } from "vitest";
import type { ColumnCategory } from "./column-category";
import { judgeMove, LOCK_POLICIES } from "./lock-policy";

const FORWARD_MOVES: [ColumnCategory, ColumnCategory][] = [
  ["not_started", "active"],
  ["not_started", "done"],
  ["active", "done"],
];

const OTHER_MOVES: [ColumnCategory, ColumnCategory][] = [
  ["not_started", "not_started"],
  ["active", "active"],
  ["done", "done"],
  ["active", "not_started"],
  ["done", "active"],
  ["done", "not_started"],
];

describe("judgeMove", () => {
  it("allows any move of an unlocked card", () => {
    for (const policy of LOCK_POLICIES) {
      for (const [from, to] of [...FORWARD_MOVES, ...OTHER_MOVES]) {
        expect(judgeMove({ locked: false, from, to }, policy)).toBe("allowed");
      }
    }
  });

  it("blocks or warns when a locked card moves forward, by policy", () => {
    for (const [from, to] of FORWARD_MOVES) {
      expect(judgeMove({ locked: true, from, to }, "block")).toBe("blocked");
      expect(judgeMove({ locked: true, from, to }, "warn")).toBe("warned");
    }
  });

  it("lets a locked card stay in its category or move back", () => {
    for (const policy of LOCK_POLICIES) {
      for (const [from, to] of OTHER_MOVES) {
        expect(judgeMove({ locked: true, from, to }, policy)).toBe("allowed");
      }
    }
  });
});
