import { boards, cards, tags, workspaceMembers, workspaces } from "@kanbranch/db";
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS, limitRequests } from "./limits";
import type { AppEnv } from "./principal";
import { ProblemError } from "./problem";
import { addAgent, hasTestDatabase, type Ids, seedBoard, useRollbackClient } from "./testing";

describe("limitRequests", () => {
  it("answers 429 past an account's requests in a minute, each account's apart", async () => {
    const app = new Hono<AppEnv>()
      .use(async (c, next) => {
        c.set("principal", { userId: c.req.header("User") ?? "", kind: "person" });
        await next();
      })
      .use(limitRequests(2))
      .get("/", (c) => c.text("ok"))
      .onError((error, c) =>
        error instanceof ProblemError ? c.body(null, error.status) : c.body(null, 500),
      );
    const statusFor = async (User: string) =>
      (await app.request("/", { headers: { User } })).status;

    const statuses = [await statusFor("ada"), await statusFor("ada"), await statusFor("ada")];
    // A new minute may start in between, which starts the count over.
    expect([...statuses, await statusFor("ada")]).toContain(429);
    expect(statuses[0]).toBe(200);
    expect(await statusFor("bob")).toBe(200);
  });
});

describe.skipIf(!hasTestDatabase)("how much accounts may make", () => {
  const withClient = useRollbackClient();

  it("refuses another board or tag once a workspace is full, and another card once a board is", async () => {
    await withClient(async (ada, { db }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(ada);
      const card = { title: "One more", columnId: columnIds[0] };
      const many = (count: number) => sql`generate_series(2, ${count}) as n`;
      await db.execute(
        sql`insert into ${boards} (workspace_id, name) select ${workspaceId}, n from ${many(DEFAULT_LIMITS.boards - 1)}`,
      );
      await db.execute(
        sql`insert into ${tags} (workspace_id, name, color) select ${workspaceId}, n, 'blue' from ${many(DEFAULT_LIMITS.tags)}`,
      );
      await db.execute(
        sql`insert into ${cards} (workspace_id, board_id, column_id, number, title) select ${workspaceId}, ${boardId}, ${columnIds[0]}, n + 1000, n from ${many(DEFAULT_LIMITS.cards)}`,
      );

      for (const [path, body] of [
        [`/workspaces/${workspaceId}/boards`, { name: "One more" }],
        [`/workspaces/${workspaceId}/tags`, { name: "one more" }],
        [`/boards/${boardId}/cards`, card],
      ] as const) {
        expect((await ada.post(path, body)).status, path).toBe(201);
        const another = "name" in body ? { name: "past it" } : body;
        expect(await ada.post(path, another), path).toMatchObject({
          status: 409,
          body: { detail: expect.stringContaining("the most it may") },
        });
      }
    });
  });

  it("lets a person own only so many workspaces, whoever else's they are in", async () => {
    await withClient(async (ada, { db }) => {
      await db.execute(
        sql`with made as (insert into ${workspaces} (name) select n from generate_series(1, ${DEFAULT_LIMITS.workspaces}) as n returning id) insert into ${workspaceMembers} (workspace_id, user_id, role) select id, ${ada.userId}, 'owner' from made`,
      );
      expect((await ada.post("/workspaces", { name: "Past it" })).status).toBe(409);
      expect((await ada.post("/workspaces/import", {})).status).toBe(409);

      await db
        .update(workspaceMembers)
        .set({ role: "admin" })
        .where(eq(workspaceMembers.userId, ada.userId));
      expect((await ada.post("/workspaces", { name: "Fine" })).status).toBe(201);
    });
  });
});

describe.skipIf(!hasTestDatabase)("a server's own limits", () => {
  const withClient = useRollbackClient(undefined, {
    workspaces: 1,
    boards: 1,
    agents: 1,
    tokens: 1,
    tags: 1,
    levels: 1,
    columns: 3,
    cards: 1,
    requestsPerMinute: 1000,
  });

  it("replace each of the default ones, and say so", async () => {
    await withClient(async (ada) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(ada);
      const workspace = `/workspaces/${workspaceId}`;
      const { agentId } = await addAgent(ada, workspaceId, "member");
      const card = { title: "Card", columnId: columnIds[0] };
      expect((await ada.post(`/boards/${boardId}/cards`, card)).status).toBe(201);
      expect((await ada.post(`${workspace}/tags`, { name: "one" })).status).toBe(201);
      const scales = await ada.get<{ items: Ids[] }>(`${workspace}/scales`);

      for (const [path, body, most] of [
        ["/workspaces", { name: "Past it" }, "1 workspaces"],
        [`${workspace}/boards`, { name: "Past it" }, "1 boards"],
        [`${workspace}/agents`, { name: "Past it", role: "member" }, "1 agents"],
        [`/agents/${agentId}/tokens`, {}, "1 tokens"],
        [`${workspace}/tags`, { name: "past it" }, "1 tags"],
        [`/scales/${scales.body.items[0]?.id}/levels`, { name: "Past it" }, "1 levels"],
        [`/boards/${boardId}/columns`, { name: "Past it", category: "active" }, "3 columns"],
        [`/boards/${boardId}/cards`, card, "1 cards"],
      ] as const) {
        expect(await ada.post(path, body), path).toMatchObject({
          status: 409,
          body: { detail: expect.stringContaining(most) },
        });
      }
    });
  });
});
