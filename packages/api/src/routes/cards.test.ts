import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import { hasTestDatabase, seedBoard, seedCards, useRollbackClient } from "../testing";

async function titlesIn(
  client: InProcessClient,
  boardId: string,
  columnId: string,
): Promise<string[]> {
  const board = await client.get<{ cards: { title: string; columnId: string }[] }>(
    `/boards/${boardId}`,
  );
  return board.body.cards.filter((card) => card.columnId === columnId).map((card) => card.title);
}

describe.skipIf(!hasTestDatabase)("card routes", () => {
  const withClient = useRollbackClient();

  it("creates a card last in its column, or before a named card", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo] = columnIds;
      const [first] = await seedCards(client, boardId, todo, ["First", "Last"]);

      const created = await client.post(`/boards/${boardId}/cards`, {
        title: "Urgent",
        description: "Do this before anything else.",
        columnId: todo,
        beforeId: first,
      });
      expect(created).toMatchObject({
        status: 201,
        body: { title: "Urgent", description: "Do this before anything else.", columnId: todo },
      });
      expect(await titlesIn(client, boardId, todo)).toEqual(["Urgent", "First", "Last"]);
    });
  });

  it("rejects a column from another board", async () => {
    await withClient(async (client) => {
      const home = await seedBoard(client, "Home");
      const away = await seedBoard(client, "Away");
      const response = await client.post(`/boards/${home.boardId}/cards`, {
        title: "Lost",
        columnId: away.columnIds[0],
      });
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ issues: [{ path: "columnId" }] });
    });
  });

  it("edits a card's title and description", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [cardId] = await seedCards(client, boardId, columnIds[0], ["Draft"]);

      const updated = await client.patch(`/cards/${cardId}`, {
        title: "Final",
        description: "Details",
      });
      expect(updated).toMatchObject({
        status: 200,
        body: { title: "Final", description: "Details" },
      });
      expect((await client.get(`/cards/${cardId}`)).body).toEqual(updated.body);
    });
  });

  it("moves a card within its column and across columns", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo, doing] = columnIds;
      const [first, second, third] = await seedCards(client, boardId, todo, ["A", "B", "C"]);
      const [busy] = await seedCards(client, boardId, doing, ["Busy"]);

      await client.post(`/cards/${third}/move`, { columnId: todo, beforeId: first });
      expect(await titlesIn(client, boardId, todo)).toEqual(["C", "A", "B"]);

      const moved = await client.post(`/cards/${second}/move`, { columnId: doing, beforeId: busy });
      expect(moved).toMatchObject({ status: 200, body: { columnId: doing } });
      expect(await titlesIn(client, boardId, todo)).toEqual(["C", "A"]);
      expect(await titlesIn(client, boardId, doing)).toEqual(["B", "Busy"]);
    });
  });

  it("refuses a beforeId outside the target column", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo, doing] = columnIds;
      const [card, neighbour] = await seedCards(client, boardId, todo, ["A", "B"]);

      const response = await client.post(`/cards/${card}/move`, {
        columnId: doing,
        beforeId: neighbour,
      });
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ issues: [{ path: "beforeId" }] });
    });
  });

  it("deletes a card", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [cardId] = await seedCards(client, boardId, columnIds[0], ["Doomed"]);

      expect((await client.delete(`/cards/${cardId}`)).status).toBe(204);
      expect((await client.get(`/cards/${cardId}`)).status).toBe(404);
      expect((await client.delete(`/cards/${cardId}`)).status).toBe(404);
    });
  });
});
