import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import { hasTestDatabase, type Ids, seedBoard, seedCards, useRollbackClient } from "../testing";

async function columnNames(client: InProcessClient, boardId: string): Promise<string[]> {
  const board = await client.get<{ columns: { name: string }[] }>(`/boards/${boardId}`);
  return board.body.columns.map((column) => column.name);
}

describe.skipIf(!hasTestDatabase)("column routes", () => {
  const withClient = useRollbackClient();

  it("adds a column last, or before a named column", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);

      const review = await client.post(`/boards/${boardId}/columns`, {
        name: "Review",
        category: "active",
        beforeId: columnIds[2],
      });
      expect(review.status).toBe(201);
      await client.post(`/boards/${boardId}/columns`, { name: "Archive", category: "done" });

      expect(await columnNames(client, boardId)).toEqual([
        "To do",
        "In progress",
        "Review",
        "Done",
        "Archive",
      ]);
    });
  });

  it("rejects a beforeId from another board", async () => {
    await withClient(async (client) => {
      const home = await seedBoard(client, "Home");
      const away = await seedBoard(client, "Away");
      const response = await client.post(`/boards/${home.boardId}/columns`, {
        name: "Lost",
        category: "active",
        beforeId: away.columnIds[0],
      });
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ issues: [{ path: "beforeId" }] });
    });
  });

  it("renames a column and changes its category", async () => {
    await withClient(async (client) => {
      const { columnIds } = await seedBoard(client);
      const updated = await client.patch(`/columns/${columnIds[1]}`, {
        name: "Doing",
        category: "done",
      });
      expect(updated).toMatchObject({ status: 200, body: { name: "Doing", category: "done" } });
    });
  });

  it("moves a column to the front, to the end, and refuses to place it before itself", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo, doing, done] = columnIds;

      await client.post(`/columns/${done}/move`, { beforeId: todo });
      expect(await columnNames(client, boardId)).toEqual(["Done", "To do", "In progress"]);

      await client.post(`/columns/${done}/move`, {});
      expect(await columnNames(client, boardId)).toEqual(["To do", "In progress", "Done"]);

      const self = await client.post(`/columns/${doing}/move`, { beforeId: doing });
      expect(self.status).toBe(400);
    });
  });

  it("deletes an empty column but refuses one that holds cards", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo, doing] = columnIds;
      await seedCards(client, boardId, todo, ["Busy"]);

      const busy = await client.delete(`/columns/${todo}`);
      expect(busy.status).toBe(409);
      expect(busy.body).toMatchObject({ detail: expect.stringContaining("1 card") });

      expect((await client.delete(`/columns/${doing}`)).status).toBe(204);
      expect(await columnNames(client, boardId)).toEqual(["To do", "Done"]);
    });
  });

  it("restores a deleted column with its id and place, once, for members only", async () => {
    await withClient(async (client, { signUp }) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo, doing] = columnIds;
      const [card] = await seedCards(client, boardId, doing, ["Plan"]);
      await client.delete(`/cards/${card}`);
      await client.delete(`/columns/${doing}`);
      const outsider = await signUp("Bob");
      expect((await outsider.post(`/columns/${doing}/restore`)).status).toBe(404);

      const restored = await client.post(`/columns/${doing}/restore`);
      expect(restored).toMatchObject({
        status: 201,
        body: { id: doing, name: "In progress", category: "active" },
      });
      expect(await columnNames(client, boardId)).toEqual(["To do", "In progress", "Done"]);
      expect((await client.post(`/columns/${doing}/restore`)).status).toBe(404);
      expect((await client.post(`/columns/${todo}/restore`)).status).toBe(404);
      const back = await client.post(`/cards/${card}/restore`);
      expect(back).toMatchObject({ status: 201, body: { columnId: doing } });
    });
  });

  it("restores a column beside the one that took its place", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [, , done] = columnIds;
      await client.delete(`/columns/${done}`);
      await client.post(`/boards/${boardId}/columns`, { name: "Shipped", category: "done" });

      expect((await client.post(`/columns/${done}/restore`)).status).toBe(201);
      expect(await columnNames(client, boardId)).toEqual([
        "To do",
        "In progress",
        "Shipped",
        "Done",
      ]);
    });
  });

  it("answers 404 for unknown columns", async () => {
    await withClient(async (client) => {
      const unknown = "01900000-0000-7000-8000-000000000000";
      const board = await client.post<Ids>(`/boards/${unknown}/columns`, {
        name: "X",
        category: "active",
      });
      expect(board.status).toBe(404);
      expect((await client.patch(`/columns/${unknown}`, { name: "X" })).status).toBe(404);
      expect((await client.post(`/columns/${unknown}/move`, {})).status).toBe(404);
      expect((await client.delete(`/columns/${unknown}`)).status).toBe(404);
    });
  });
});
