import { type Database, deletedCards, deletedParts } from "@kanbranch/db";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetExpiredDeletions, keepForgettingDeletions } from "./deletion-expiry";
import { fakeLog, hasTestDatabase, seedBoard, seedCards, useRollbackClient } from "./testing";

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

describe.skipIf(!hasTestDatabase)("forgetExpiredDeletions", () => {
  const withClient = useRollbackClient();

  it("forgets the cards and columns deleted longer ago than they are kept", async () => {
    await withClient(async (client, { db }) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [first = "", oldColumn = "", recentColumn = ""] = columnIds;
      const [old = "", recent = ""] = await seedCards(client, boardId, first, ["Old", "Recent"]);
      for (const path of [
        `/cards/${old}`,
        `/cards/${recent}`,
        `/columns/${oldColumn}`,
        `/columns/${recentColumn}`,
      ]) {
        expect((await client.delete(path)).status).toBe(204);
      }
      const deletedAt = daysAgo(8);
      await db.update(deletedCards).set({ deletedAt }).where(eq(deletedCards.cardId, old));
      await db.update(deletedParts).set({ deletedAt }).where(eq(deletedParts.id, oldColumn));

      await forgetExpiredDeletions(db, 7);

      expect((await client.post(`/cards/${old}/restore`)).status).toBe(404);
      expect((await client.post(`/columns/${oldColumn}/restore`)).status).toBe(404);
      expect((await client.post(`/cards/${recent}/restore`)).status).toBe(201);
      expect((await client.post(`/columns/${recentColumn}/restore`)).status).toBe(201);
    });
  });
});

describe("keepForgettingDeletions", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("tries again every hour after a failure, until stopped", async () => {
    vi.useFakeTimers();
    const failing = vi.fn(() => {
      throw new Error("The database is down.");
    });
    const log = fakeLog();
    const stop = new AbortController();
    keepForgettingDeletions({ delete: failing } as unknown as Database, {
      keepDays: 30,
      log,
      signal: stop.signal,
    });
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(failing).toHaveBeenCalledTimes(2);
    expect(log.error).toHaveBeenCalledTimes(2);

    stop.abort();
    await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);
    expect(failing).toHaveBeenCalledTimes(2);
  });
});
