import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { boardChanges } from "./board-settings";

describe("boardChanges", () => {
  const board = fixtureBoard();

  it("sends only what changed", () => {
    expect(boardChanges(board, { name: "Launch plan", lockPolicy: "warn" })).toEqual({
      lockPolicy: "warn",
    });
    expect(boardChanges(board, { name: "Q3 launch", lockPolicy: "block" })).toEqual({
      name: "Q3 launch",
    });
    expect(boardChanges(board, { name: "Q3 launch", lockPolicy: "warn" })).toEqual({
      name: "Q3 launch",
      lockPolicy: "warn",
    });
  });

  it("compares the name as the API stores it, trimmed", () => {
    expect(boardChanges(board, { name: "  Launch plan ", lockPolicy: "block" })).toBeUndefined();
    expect(boardChanges(board, { name: " Q3 launch ", lockPolicy: "block" })).toEqual({
      name: "Q3 launch",
    });
  });
});
