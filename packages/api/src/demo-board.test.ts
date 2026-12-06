import { describe, expect, it } from "vitest";
import { createDemoBoard } from "./demo-board";
import { hasTestDatabase, useRollbackClient } from "./testing";

describe.skipIf(!hasTestDatabase)("createDemoBoard", () => {
  const withClient = useRollbackClient();

  it("creates a board whose cards wait on unfinished prerequisites", async () => {
    await withClient(async (client) => {
      const { boardId } = await createDemoBoard(client);

      const board = await client.get<{ cards: { title: string; locked: boolean }[] }>(
        `/boards/${boardId}`,
      );
      const lockedTitles = board.body.cards.filter((card) => card.locked).map((card) => card.title);
      expect(lockedTitles.toSorted()).toEqual([
        "Announce the beta",
        "Beta test",
        "Build the web app",
        "Launch",
      ]);
    });
  });
});
