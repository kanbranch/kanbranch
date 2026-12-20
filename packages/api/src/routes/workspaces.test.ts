import { users } from "@kanbranch/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  addAgent,
  addMember,
  hasTestDatabase,
  type Ids,
  seedBoard,
  useRollbackClient,
} from "../testing";

describe.skipIf(!hasTestDatabase)("workspace routes", () => {
  const withClient = useRollbackClient();

  it("creates, lists and gets workspaces, with the creator as owner", async () => {
    await withClient(async (client) => {
      const created = await client.post<Ids>("/workspaces", { name: "  Acme  " });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ name: "Acme", role: "owner" });

      const listed = await client.get<{ items: Ids[] }>("/workspaces");
      expect(listed.body.items.map((item) => item.id)).toEqual([created.body.id]);

      const fetched = await client.get(`/workspaces/${created.body.id}`);
      expect(fetched).toEqual({ status: 200, body: created.body });
    });
  });

  it("rejects a blank name and unknown fields", async () => {
    await withClient(async (client) => {
      const blank = await client.post("/workspaces", { name: "   " });
      expect(blank.status).toBe(400);
      expect(blank.body).toMatchObject({ issues: [{ path: "name" }] });

      const extra = await client.post("/workspaces", { name: "Acme", plan: "pro" });
      expect(extra.status).toBe(400);
    });
  });

  it("answers 404 for an unknown workspace and 400 for a malformed id", async () => {
    await withClient(async (client) => {
      const missing = await client.get("/workspaces/01900000-0000-7000-8000-000000000000");
      expect(missing.status).toBe(404);

      const malformed = await client.get("/workspaces/not-a-uuid");
      expect(malformed.status).toBe(400);
      expect(malformed.body).toMatchObject({ issues: [{ path: "workspaceId" }] });
    });
  });

  it("shows each user only their own workspaces", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspace = await ada.post<Ids>("/workspaces", { name: "Ada's" });
      const bob = await signUp("Bob");

      expect((await bob.get("/workspaces")).body).toEqual({ items: [] });
      expect((await bob.get(`/workspaces/${workspace.body.id}`)).status).toBe(404);
    });
  });

  it("shows a member their own role", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspace = await ada.post<Ids>("/workspaces", { name: "Shared" });
      const bob = await signUp("Bob");
      await addMember(ada, workspace.body.id, bob, "member");

      const listed = await bob.get("/workspaces");
      expect(listed.body).toMatchObject({ items: [{ id: workspace.body.id, role: "member" }] });
    });
  });

  it("lets owners and admins rename a workspace, but not members", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspace = await ada.post<Ids>("/workspaces", { name: "Acme" });
      const path = `/workspaces/${workspace.body.id}`;
      const admin = await signUp("Bob");
      const member = await signUp("Cy");
      await addMember(ada, workspace.body.id, admin, "admin");
      await addMember(ada, workspace.body.id, member, "member");

      const byOwner = await ada.patch(path, { name: "  Acme Labs " });
      expect(byOwner).toMatchObject({ status: 200, body: { name: "Acme Labs", role: "owner" } });

      const byAdmin = await admin.patch(path, { name: "Acme Inc" });
      expect(byAdmin).toMatchObject({ status: 200, body: { name: "Acme Inc", role: "admin" } });

      const byMember = await member.patch(path, { name: "Mine now" });
      expect(byMember.status).toBe(403);
      expect(byMember.body).toMatchObject({ detail: expect.stringContaining("member") });
      expect((await ada.get(path)).body).toMatchObject({ name: "Acme Inc" });
    });
  });

  it("gives a workspace a Markdown description, which owners and admins change", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspace = await ada.post<Ids>("/workspaces", { name: "Acme" });
      expect(workspace.body).toMatchObject({ description: "" });
      const path = `/workspaces/${workspace.body.id}`;
      const member = await signUp("Bob");
      await addMember(ada, workspace.body.id, member, "member");

      const described = await ada.patch(path, { description: "**Ship** by Friday.\n" });
      expect(described).toMatchObject({
        status: 200,
        body: { name: "Acme", description: "**Ship** by Friday.\n" },
      });
      expect((await member.get("/workspaces")).body).toMatchObject({
        items: [{ description: "**Ship** by Friday.\n" }],
      });

      expect((await member.patch(path, { description: "" })).status).toBe(403);
      expect((await ada.patch(path, { description: "x".repeat(20_001) })).status).toBe(400);
      expect((await ada.patch(path, { description: "" })).body).toMatchObject({
        description: "",
      });
    });
  });

  it("starts new boards with the workspace's columns, which owners and admins choose", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspace = await ada.post<Ids>("/workspaces", { name: "Acme" });
      const path = `/workspaces/${workspace.body.id}`;
      const defaults = [
        { name: "To do", category: "not_started" },
        { name: "In progress", category: "active" },
        { name: "Done", category: "done" },
      ];
      expect(workspace.body).toMatchObject({ newBoardColumns: defaults });
      const member = await signUp("Bob");
      await addMember(ada, workspace.body.id, member, "member");

      const preset = [
        { name: "Ideas", category: "not_started" },
        { name: "Doing", category: "active" },
        { name: "Review", category: "active" },
        { name: "Shipped", category: "done" },
      ];
      const set = await ada.patch(path, { newBoardColumns: preset });
      expect(set).toMatchObject({ status: 200, body: { newBoardColumns: preset } });
      const board = await member.post<{ columns: { name: string; category: string }[] }>(
        `${path}/boards`,
        { name: "Launch" },
      );
      expect(board.body.columns.map(({ name, category }) => ({ name, category }))).toEqual(preset);

      expect((await member.patch(path, { newBoardColumns: null })).status).toBe(403);
      for (const invalid of [
        [],
        [{ name: " ", category: "done" }],
        [{ name: "Done", category: "finished" }],
        [{ name: "Done", category: "done", color: "red" }],
        Array.from({ length: 21 }, (_, index) => ({ name: `C${index}`, category: "active" })),
      ]) {
        expect((await ada.patch(path, { newBoardColumns: invalid })).status).toBe(400);
      }

      const reset = await ada.patch(path, { newBoardColumns: null });
      expect(reset.body).toMatchObject({ newBoardColumns: defaults });
    });
  });

  it("lets only owners delete a workspace, with its boards", async () => {
    await withClient(async (ada, { signUp }) => {
      const { workspaceId, boardId } = await seedBoard(ada);
      const admin = await signUp("Bob");
      await addMember(ada, workspaceId, admin, "admin");

      expect((await admin.delete(`/workspaces/${workspaceId}`)).status).toBe(403);
      expect((await ada.get(`/boards/${boardId}`)).status).toBe(200);

      expect((await ada.delete(`/workspaces/${workspaceId}`)).status).toBe(204);
      expect((await ada.get(`/workspaces/${workspaceId}`)).status).toBe(404);
      expect((await ada.get(`/boards/${boardId}`)).status).toBe(404);
      expect((await admin.get("/workspaces")).body).toEqual({ items: [] });
    });
  });

  it("deletes the workspace's agents with it, users included", async () => {
    await withClient(async (ada, { db, withToken }) => {
      const workspace = await ada.post<Ids>("/workspaces", { name: "Acme" });
      const { agentId, secret } = await addAgent(ada, workspace.body.id, "member");

      expect((await ada.delete(`/workspaces/${workspace.body.id}`)).status).toBe(204);

      expect(await db.select().from(users).where(eq(users.id, agentId))).toEqual([]);
      expect((await withToken(secret).get("/workspaces")).status).toBe(401);
      expect((await ada.get("/workspaces")).status).toBe(200);
    });
  });

  it("refuses an empty rename", async () => {
    await withClient(async (client) => {
      const workspace = await client.post<Ids>("/workspaces", { name: "Acme" });
      const empty = await client.patch(`/workspaces/${workspace.body.id}`, {});
      expect(empty.status).toBe(400);
    });
  });
});
