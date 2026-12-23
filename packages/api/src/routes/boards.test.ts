import { boards, workspaces } from "@kanbranch/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import {
  addMember,
  hasTestDatabase,
  type Ids,
  seedBoard,
  seedCards,
  useRollbackClient,
} from "../testing";

const UNKNOWN_ID = "01900000-0000-7000-8000-000000000000";

interface BoardDetail {
  id: string;
  name: string;
  columns: { id: string; name: string; category: string }[];
  cards: { id: string; title: string; columnId: string }[];
}

describe.skipIf(!hasTestDatabase)("board routes", () => {
  const withClient = useRollbackClient();

  it("creates a board with the default columns in order", async () => {
    await withClient(async (client) => {
      const workspace = await client.post<Ids>("/workspaces", { name: "Acme" });
      const created = await client.post<BoardDetail>(`/workspaces/${workspace.body.id}/boards`, {
        name: "Roadmap",
      });

      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({
        name: "Roadmap",
        workspaceId: workspace.body.id,
        lockPolicy: "block",
      });
      expect(created.body.columns.map(({ name, category }) => ({ name, category }))).toEqual([
        { name: "To do", category: "not_started" },
        { name: "In progress", category: "active" },
        { name: "Done", category: "done" },
      ]);
      expect(created.body.cards).toEqual([]);
    });
  });

  it("returns a board with its cards grouped by column", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo, , done] = columnIds;
      await seedCards(client, boardId, done, ["Shipped"]);
      await seedCards(client, boardId, todo, ["First", "Second"]);

      const fetched = await client.get<BoardDetail>(`/boards/${boardId}`);
      expect(fetched.status).toBe(200);
      const titlesByColumn = Object.groupBy(fetched.body.cards, (card) => card.columnId);
      expect(titlesByColumn[todo]?.map((card) => card.title)).toEqual(["First", "Second"]);
      expect(titlesByColumn[done]?.map((card) => card.title)).toEqual(["Shipped"]);
    });
  });

  it("lists a workspace's boards with how much they hold", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const [todo, , done] = columnIds;
      await seedCards(client, boardId, todo, ["First", "Second"]);
      await seedCards(client, boardId, done, ["Shipped"]);
      const empty = await client.post<Ids>(`/workspaces/${workspaceId}/boards`, { name: "Empty" });

      const listed = await client.get<{ items: Ids[] }>(`/workspaces/${workspaceId}/boards`);
      expect(listed.body.items).toMatchObject([
        { id: boardId, columnCount: 3, cardCount: 3, doneCardCount: 1 },
        { id: empty.body.id, columnCount: 3, cardCount: 0, doneCardCount: 0 },
      ]);
    });
  });

  it("keeps each person's places in the tree their own", async () => {
    await withClient(async (ada, { signUp }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(ada);
      const [plan = ""] = await seedCards(ada, boardId, columnIds[0], ["Plan"]);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "member");
      const spotOf = async (client: InProcessClient) =>
        (await client.get<{ treeSpot: unknown }>(`/cards/${plan}`)).body.treeSpot;
      const place = (client: InProcessClient, x: number) =>
        client.put(`/boards/${boardId}/tree-spots`, {
          spots: [{ cardId: plan, spot: { x, y: 0 } }],
        });

      await place(ada, 40);
      expect(await spotOf(bob)).toBeNull();
      await place(bob, 80);
      expect(await spotOf(ada)).toEqual({ x: 40, y: 0 });
      expect(await spotOf(bob)).toEqual({ x: 80, y: 0 });
    });
  });

  it("tells when a board and its workspace last changed, with what they hold", async () => {
    await withClient(async (client, { db }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const past = new Date("2026-01-01T00:00:00.000Z");
      await db.update(boards).set({ lastActivityAt: past }).where(eq(boards.id, boardId));
      await db
        .update(workspaces)
        .set({ lastActivityAt: past })
        .where(eq(workspaces.id, workspaceId));
      const board = await client.get<{ lastActivityAt: string }>(`/boards/${boardId}`);
      expect(board.body.lastActivityAt).toBe(past.toISOString());

      await seedCards(client, boardId, columnIds[0], ["New"]);

      const after = await client.get<{ createdAt: string; lastActivityAt: string }>(
        `/boards/${boardId}`,
      );
      // Everything in the test's transaction happens at its start.
      expect(after.body.lastActivityAt).toBe(after.body.createdAt);
      const listed = await client.get<{ items: { lastActivityAt: string }[] }>(
        `/workspaces/${workspaceId}/boards`,
      );
      expect(listed.body.items[0]?.lastActivityAt).toBe(after.body.createdAt);
      const workspace = await client.get<{ lastActivityAt: string }>(`/workspaces/${workspaceId}`);
      expect(workspace.body.lastActivityAt).toBe(after.body.createdAt);
    });
  });

  it("renames a board and rejects an empty change", async () => {
    await withClient(async (client) => {
      const { boardId } = await seedBoard(client);

      const renamed = await client.patch(`/boards/${boardId}`, { name: "Renamed" });
      expect(renamed).toMatchObject({ status: 200, body: { name: "Renamed" } });

      const empty = await client.patch(`/boards/${boardId}`, {});
      expect(empty.status).toBe(400);
    });
  });

  it("sets the lock policy on create and edit", async () => {
    await withClient(async (client) => {
      const workspace = await client.post<Ids>("/workspaces", { name: "Acme" });
      const created = await client.post<Ids>(`/workspaces/${workspace.body.id}/boards`, {
        name: "Loose",
        lockPolicy: "warn",
      });
      expect(created.body).toMatchObject({ lockPolicy: "warn" });

      const strict = await client.patch(`/boards/${created.body.id}`, { lockPolicy: "block" });
      expect(strict).toMatchObject({ status: 200, body: { name: "Loose", lockPolicy: "block" } });

      const unknown = await client.patch(`/boards/${created.body.id}`, { lockPolicy: "ignore" });
      expect(unknown.status).toBe(400);
    });
  });

  it("places cards in its tree, which a restored card gets back", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [plan = "", build = ""] = await seedCards(client, boardId, columnIds[0], [
        "Plan",
        "Build",
      ]);
      const other = await seedBoard(client, "Other");
      const [stranger = ""] = await seedCards(client, other.boardId, other.columnIds[0], ["Else"]);
      const card = async (id: string) =>
        (await client.get<{ treeSpot: unknown; updatedAt: string }>(`/cards/${id}`)).body;
      const before = await card(plan);
      expect(before.treeSpot).toBeNull();

      const placed = await client.put(`/boards/${boardId}/tree-spots`, {
        spots: [
          { cardId: plan, spot: { x: -40, y: 120 } },
          { cardId: stranger, spot: { x: 0, y: 0 } },
        ],
      });
      expect(placed).toMatchObject({
        status: 200,
        body: { items: [{ cardId: plan, spot: { x: -40, y: 120 } }] },
      });
      expect(await card(plan)).toEqual({ ...before, treeSpot: { x: -40, y: 120 } });
      expect((await card(build)).treeSpot).toBeNull();
      expect((await card(stranger)).treeSpot).toBeNull();

      await client.delete(`/cards/${plan}`);
      await client.post(`/cards/${plan}/restore`);
      expect((await card(plan)).treeSpot).toEqual({ x: -40, y: 120 });
      await client.put(`/boards/${boardId}/tree-spots`, { spots: [{ cardId: plan, spot: null }] });
      expect((await card(plan)).treeSpot).toBeNull();

      const twice = [
        { cardId: plan, spot: null },
        { cardId: plan, spot: { x: 0, y: 0 } },
      ];
      const refused = await client.put(`/boards/${boardId}/tree-spots`, { spots: twice });
      expect(refused.status).toBe(400);
    });
  });

  it("deletes a board with everything on it", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [cardId] = await seedCards(client, boardId, columnIds[0], ["Doomed"]);

      expect((await client.delete(`/boards/${boardId}`)).status).toBe(204);
      expect((await client.get(`/boards/${boardId}`)).status).toBe(404);
      expect((await client.get(`/cards/${cardId}`)).status).toBe(404);
    });
  });

  it("answers 404 for unknown workspaces and boards", async () => {
    await withClient(async (client) => {
      expect((await client.post(`/workspaces/${UNKNOWN_ID}/boards`, { name: "X" })).status).toBe(
        404,
      );
      expect((await client.get(`/workspaces/${UNKNOWN_ID}/boards`)).status).toBe(404);
      expect((await client.get(`/boards/${UNKNOWN_ID}`)).status).toBe(404);
      expect((await client.patch(`/boards/${UNKNOWN_ID}`, { name: "X" })).status).toBe(404);
      expect((await client.delete(`/boards/${UNKNOWN_ID}`)).status).toBe(404);
    });
  });
});
