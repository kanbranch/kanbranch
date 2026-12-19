import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import { insertCard, listCardPositions } from "../store/cards";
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

  it("numbers cards across the workspace's boards, never giving a number twice", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const other = await client.post<{ id: string; columns: { id: string }[] }>(
        `/workspaces/${workspaceId}/boards`,
        { name: "Other" },
      );
      const elsewhere = await seedBoard(client, "Elsewhere");
      const numberOf = async (cardBoardId: string, columnId: string, title: string) =>
        (await client.post<{ number: number }>(`/boards/${cardBoardId}/cards`, { title, columnId }))
          .body.number;

      expect(await numberOf(boardId, columnIds[0], "First")).toBe(1);
      expect(await numberOf(other.body.id, other.body.columns[0]?.id ?? "", "Second")).toBe(2);
      expect(await numberOf(elsewhere.boardId, elsewhere.columnIds[0], "Own count")).toBe(1);

      const [doomed] = await seedCards(client, boardId, columnIds[0], ["Doomed"]);
      await client.delete(`/cards/${doomed}`);
      expect(await numberOf(boardId, columnIds[0], "After the deleted #3")).toBe(4);
    });
  });

  it("finds a card by its workspace and number, whatever its board", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const other = await client.post<{ id: string; columns: { id: string }[] }>(
        `/workspaces/${workspaceId}/boards`,
        { name: "Other" },
      );
      await seedCards(client, boardId, columnIds[0], ["First"]);
      const [second] = await seedCards(client, other.body.id, other.body.columns[0]?.id ?? "", [
        "Second",
      ]);
      const elsewhere = await seedBoard(client, "Elsewhere");

      expect(await client.get(`/workspaces/${workspaceId}/cards/2`)).toMatchObject({
        status: 200,
        body: { id: second, number: 2, title: "Second", boardId: other.body.id, locked: false },
      });
      expect(await client.get(`/workspaces/${elsewhere.workspaceId}/cards/2`)).toMatchObject({
        status: 404,
        body: { detail: "Card #2 does not exist." },
      });
      expect((await client.get(`/workspaces/${workspaceId}/cards/two`)).status).toBe(400);
      expect((await client.get(`/workspaces/${workspaceId}/cards/0`)).status).toBe(400);
    });
  });

  it("uses no number for a card the database refuses", async () => {
    await withClient(async (client, { db }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const [todo] = columnIds;
      await seedCards(client, boardId, todo, ["First"]);
      const [taken] = await listCardPositions(db, todo);

      // What a request that lost a position race to another one sends.
      const raced = insertCard(db, {
        workspaceId,
        boardId,
        columnId: todo,
        title: "Raced",
        position: taken?.position ?? "",
      });
      await expect(raced).rejects.toThrow();

      const created = await client.post(`/boards/${boardId}/cards`, {
        title: "Second",
        columnId: todo,
      });
      expect(created.body).toMatchObject({ number: 2 });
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
