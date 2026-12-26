import { describe, expect, it } from "vitest";
import type { UndoStep } from "./board-undo";
import { MAX_UNDO_STEPS, UndoHistory } from "./undo-history";

function step(action: string): UndoStep {
  return { action, transitions: [] };
}

describe("UndoHistory", () => {
  it("runs a board's work one after another, also after some fails", async () => {
    const history = new UndoHistory();
    const ran: string[] = [];
    const first = Promise.withResolvers<void>();
    const failing = history.inTurn("board", async () => {
      await first.promise;
      ran.push("first");
      throw new Error("refused");
    });
    const second = history.inTurn("board", async () => void ran.push("second"));
    await history.inTurn("other", async () => void ran.push("other"));

    first.resolve();
    await expect(failing).rejects.toThrow("refused");
    await second;
    expect(ran).toEqual(["other", "first", "second"]);
  });

  it("undoes the last step first, and keeps each board's apart", () => {
    const history = new UndoHistory();
    history.record("one", step("first"));
    history.record("one", step("second"));
    history.record("two", step("elsewhere"));

    expect(history.popUndo("one")?.action).toBe("second");
    expect(history.popUndo("one")?.action).toBe("first");
    expect(history.popUndo("one")).toBeUndefined();
    expect(history.popUndo("two")?.action).toBe("elsewhere");
  });

  it("forgets what was undone once something new is done", () => {
    const history = new UndoHistory();
    history.pushRedo("one", step("undone"));
    history.pushRedo("two", step("kept"));
    history.record("one", step("new"));

    expect(history.popRedo("one")).toBeUndefined();
    expect(history.popRedo("two")?.action).toBe("kept");
  });

  it("joins transitions to the last step", () => {
    const history = new UndoHistory();
    history.join("one", [
      { kind: "cardPresence", card: {} as never, links: [], before: false, after: true },
    ]);
    expect(history.popUndo("one")).toBeUndefined();

    history.record("one", step("moving"));
    const sorting = {
      kind: "laneSort",
      columnId: "todo",
      before: { key: "score", order: "desc" },
      after: { key: "manual", order: "desc" },
    } as const;
    history.join("one", [sorting]);
    expect(history.popUndo("one")).toEqual({ action: "moving", transitions: [sorting] });
  });

  it(`keeps the last ${MAX_UNDO_STEPS} steps of a board`, () => {
    const history = new UndoHistory();
    for (let index = 0; index <= MAX_UNDO_STEPS; index++) {
      history.record("one", step(String(index)));
    }
    const actions: string[] = [];
    for (let taken = history.popUndo("one"); taken; taken = history.popUndo("one")) {
      actions.push(taken.action);
    }
    expect(actions).toHaveLength(MAX_UNDO_STEPS);
    expect(actions.at(-1)).toBe("1");
  });
});
