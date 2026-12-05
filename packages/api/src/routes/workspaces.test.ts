import { describe, expect, it } from "vitest";
import { hasTestDatabase, type Ids, useRollbackClient } from "../testing";

describe.skipIf(!hasTestDatabase)("workspace routes", () => {
  const withClient = useRollbackClient();

  it("creates, lists and gets workspaces", async () => {
    await withClient(async (client) => {
      const created = await client.post<Ids>("/workspaces", { name: "  Acme  " });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ name: "Acme" });

      const listed = await client.get<{ items: Ids[] }>("/workspaces");
      expect(listed.body.items.map((item) => item.id)).toContain(created.body.id);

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
});
