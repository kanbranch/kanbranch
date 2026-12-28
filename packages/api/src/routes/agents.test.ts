import { apiTokens, users } from "@kanbranch/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  addAgent,
  addMember,
  hasTestDatabase,
  type Ids,
  seedBoard,
  type TestUser,
  useRollbackClient,
} from "../testing";

interface TokenBody {
  readonly id: string;
  readonly hint: string;
  readonly lastUsedAt: string | null;
  readonly expiresAt: string | null;
}

interface AgentBody {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly tokens: readonly TokenBody[];
}

describe.skipIf(!hasTestDatabase)("agent routes", () => {
  const withClient = useRollbackClient();

  async function workspaceOf(owner: TestUser): Promise<string> {
    return (await owner.post<Ids>("/workspaces", { name: "Acme" })).body.id;
  }

  it("creates an agent whose token acts in its workspace with its role", async () => {
    await withClient(async (ada, { withToken }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(ada);

      const created = await ada.post(`/workspaces/${workspaceId}/agents`, {
        name: "Planner",
        role: "member",
      });
      expect(created).toMatchObject({
        status: 201,
        body: {
          agent: { workspaceId, name: "Planner", role: "member", tokens: [{ lastUsedAt: null }] },
          token: { secret: expect.stringMatching(/^kb_/), lastUsedAt: null },
        },
      });
      const { secret } = (created.body as { token: { secret: string } }).token;
      const planner = withToken(secret);

      expect((await planner.get("/workspaces")).body).toMatchObject({
        items: [{ id: workspaceId, role: "member" }],
      });
      const card = await planner.post(`/boards/${boardId}/cards`, {
        title: "From the planner",
        columnId: columnIds[0],
      });
      expect(card.status).toBe(201);
      expect((await planner.patch(`/workspaces/${workspaceId}`, { name: "Mine" })).status).toBe(
        403,
      );
    });
  });

  it("lists agents with token hints and last use, never the token", async () => {
    await withClient(async (ada, { signUp, withToken }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "member");
      const planner = await addAgent(ada, workspaceId, "member", "Planner");
      await addAgent(ada, workspaceId, "admin", "Butler");
      await withToken(planner.secret).get("/workspaces");

      const listed = await bob.get<{ items: AgentBody[] }>(`/workspaces/${workspaceId}/agents`);

      expect(listed.status).toBe(200);
      expect(listed.body.items.map(({ name, role }) => ({ name, role }))).toEqual([
        { name: "Planner", role: "member" },
        { name: "Butler", role: "admin" },
      ]);
      const [token] = listed.body.items[0]?.tokens ?? [];
      expect(token).toMatchObject({ id: planner.tokenId, hint: planner.secret.slice(0, 8) });
      expect(token?.lastUsedAt).not.toBeNull();
      expect(JSON.stringify(listed.body)).not.toContain(planner.secret);
    });
  });

  it("keeps agents out of the member list and member routes", async () => {
    await withClient(async (ada, { db }) => {
      const workspaceId = await workspaceOf(ada);
      const { agentId } = await addAgent(ada, workspaceId, "member");
      const members = `/workspaces/${workspaceId}/members`;

      expect((await ada.get<{ items: Ids[] }>(members)).body.items).toHaveLength(1);
      expect((await ada.patch(`${members}/${agentId}`, { role: "admin" })).status).toBe(404);
      expect((await ada.delete(`${members}/${agentId}`)).status).toBe(404);

      const [agentUser] = await db.select().from(users).where(eq(users.id, agentId));
      const other = (await ada.post<Ids>("/workspaces", { name: "Other" })).body.id;
      const added = await ada.post(`/workspaces/${other}/members`, {
        email: agentUser?.email,
        role: "member",
      });
      expect(added).toMatchObject({ status: 400, body: { issues: [{ path: "email" }] } });
    });
  });

  it("lets only owners and admins manage agents, never as owners", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "member");
      const agents = `/workspaces/${workspaceId}/agents`;

      expect((await bob.post(agents, { name: "Sneaky", role: "member" })).status).toBe(403);
      expect((await ada.post(agents, { name: "Boss", role: "owner" })).status).toBe(400);

      const { agentId, tokenId } = await addAgent(ada, workspaceId, "member");
      expect((await bob.patch(`/agents/${agentId}`, { name: "Renamed" })).status).toBe(403);
      expect((await bob.post(`/agents/${agentId}/tokens`, {})).status).toBe(403);
      expect((await bob.delete(`/agents/${agentId}/tokens/${tokenId}`)).status).toBe(403);
      expect((await bob.delete(`/agents/${agentId}`)).status).toBe(403);
      expect((await ada.patch(`/agents/${agentId}`, { role: "owner" })).status).toBe(400);
    });
  });

  it("renames agents and changes their role", async () => {
    await withClient(async (ada, { withToken }) => {
      const workspaceId = await workspaceOf(ada);
      const { agentId, secret } = await addAgent(ada, workspaceId, "member");

      const changed = await ada.patch(`/agents/${agentId}`, { name: "Butler", role: "admin" });
      expect(changed).toMatchObject({
        status: 200,
        body: {
          id: agentId,
          name: "Butler",
          role: "admin",
          tokens: [{ hint: secret.slice(0, 8) }],
        },
      });
      expect((await ada.patch(`/agents/${agentId}`, {})).status).toBe(400);

      const renamed = await withToken(secret).patch(`/workspaces/${workspaceId}`, { name: "Ops" });
      expect(renamed.status).toBe(200);
    });
  });

  it("keeps agents, admins too, from letting anyone in or out", async () => {
    await withClient(async (ada, { signUp, withToken }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");
      const cy = await signUp("Cy");
      await addMember(ada, workspaceId, cy, "member");
      const { agentId, tokenId, secret } = await addAgent(ada, workspaceId, "admin", "Butler");
      const butler = withToken(secret);
      const members = `/workspaces/${workspaceId}/members`;
      const person = { email: bob.email, role: "member" };
      const helper = { name: "Helper", role: "member" };

      const refused = [
        await butler.post(members, person),
        await butler.patch(`${members}/${cy.userId}`, { role: "admin" }),
        await butler.delete(`${members}/${cy.userId}`),
        await butler.get(`/workspaces/${workspaceId}/invitations`),
        await butler.post(`/workspaces/${workspaceId}/agents`, helper),
        await butler.patch(`/agents/${agentId}`, { name: "Boss" }),
        await butler.post(`/agents/${agentId}/tokens`, {}),
        await butler.delete(`/agents/${agentId}/tokens/${tokenId}`),
        await butler.delete(`/agents/${agentId}`),
      ];

      expect(refused.map(({ status }) => status)).toEqual(refused.map(() => 403));
      expect(refused[0]?.body).toMatchObject({ detail: expect.stringContaining("Only people") });
    });
  });

  it("says who made each agent and issued each token", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "admin");
      const { agentId } = await addAgent(ada, workspaceId, "member");
      const byAda = { id: ada.userId, name: "Ada", kind: "person" };
      const byBob = { id: bob.userId, name: "Bob", kind: "person" };

      const issued = await bob.post(`/agents/${agentId}/tokens`, {});
      expect(issued.body).toMatchObject({ createdBy: byBob });
      await ada.delete(`/workspaces/${workspaceId}/members/${bob.userId}`);

      expect((await ada.get(`/workspaces/${workspaceId}/agents`)).body).toMatchObject({
        items: [{ createdBy: byAda, tokens: [{ createdBy: byAda }, { createdBy: byBob }] }],
      });
    });
  });

  it("refuses to let agents create workspaces", async () => {
    await withClient(async (ada, { withToken }) => {
      const workspaceId = await workspaceOf(ada);
      const agent = withToken((await addAgent(ada, workspaceId, "admin")).secret);

      const created = await agent.post("/workspaces", { name: "Elsewhere" });

      expect(created.status).toBe(403);
      expect((await agent.get<{ items: Ids[] }>("/workspaces")).body.items).toHaveLength(1);
    });
  });

  it("issues extra tokens and revokes them one at a time", async () => {
    await withClient(async (ada, { withToken }) => {
      const workspaceId = await workspaceOf(ada);
      const first = await addAgent(ada, workspaceId, "member");

      const issued = await ada.post<{ id: string; secret: string }>(
        `/agents/${first.agentId}/tokens`,
        {},
      );
      expect(issued).toMatchObject({ status: 201, body: { expiresAt: null } });
      expect(issued.body.secret).not.toBe(first.secret);

      const revoked = await ada.delete(`/agents/${first.agentId}/tokens/${first.tokenId}`);
      expect(revoked.status).toBe(204);
      expect((await withToken(first.secret).get("/workspaces")).status).toBe(401);
      expect((await withToken(issued.body.secret).get("/workspaces")).status).toBe(200);
      expect((await ada.delete(`/agents/${first.agentId}/tokens/${first.tokenId}`)).status).toBe(
        404,
      );
    });
  });

  it("issues tokens that stop working once they expire", async () => {
    await withClient(async (ada, { db, withToken }) => {
      const workspaceId = await workspaceOf(ada);
      const inAnHour = new Date(Date.now() + 60 * 60 * 1000).toISOString();

      const created = await ada.post<{ agent: AgentBody; token: TokenBody & { secret: string } }>(
        `/workspaces/${workspaceId}/agents`,
        { name: "Temp", role: "member", tokenExpiresAt: inAnHour },
      );
      expect(created).toMatchObject({
        status: 201,
        body: { agent: { tokens: [{ expiresAt: inAnHour }] }, token: { expiresAt: inAnHour } },
      });
      const { agent, token } = created.body;
      const issued = await ada.post<TokenBody>(`/agents/${agent.id}/tokens`, {
        expiresAt: inAnHour,
      });
      expect(issued).toMatchObject({ status: 201, body: { expiresAt: inAnHour } });
      expect((await withToken(token.secret).get("/workspaces")).status).toBe(200);

      await db
        .update(apiTokens)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(apiTokens.id, token.id));
      const refused = await withToken(token.secret).get<{ detail: string }>("/workspaces");
      expect(refused.status).toBe(401);
      expect(refused.body.detail).toMatch(/expired/);
    });
  });

  it("refuses token expiry times that have passed", async () => {
    await withClient(async (ada) => {
      const workspaceId = await workspaceOf(ada);
      const { agentId } = await addAgent(ada, workspaceId, "member");
      const anHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

      const issued = await ada.post(`/agents/${agentId}/tokens`, { expiresAt: anHourAgo });
      const created = await ada.post(`/workspaces/${workspaceId}/agents`, {
        name: "Late",
        role: "member",
        tokenExpiresAt: anHourAgo,
      });

      expect(issued).toMatchObject({ status: 400, body: { issues: [{ path: "expiresAt" }] } });
      expect(created).toMatchObject({
        status: 400,
        body: { issues: [{ path: "tokenExpiresAt" }] },
      });
    });
  });

  it("revokes a token only through its own agent", async () => {
    await withClient(async (ada) => {
      const workspaceId = await workspaceOf(ada);
      const planner = await addAgent(ada, workspaceId, "member", "Planner");
      const butler = await addAgent(ada, workspaceId, "member", "Butler");

      const crossed = await ada.delete(`/agents/${planner.agentId}/tokens/${butler.tokenId}`);

      expect(crossed.status).toBe(404);
    });
  });

  it("deletes an agent with its user and tokens", async () => {
    await withClient(async (ada, { db, withToken }) => {
      const workspaceId = await workspaceOf(ada);
      const { agentId, secret } = await addAgent(ada, workspaceId, "member");

      expect((await ada.delete(`/agents/${agentId}`)).status).toBe(204);

      expect((await withToken(secret).get("/workspaces")).status).toBe(401);
      expect(await db.select().from(users).where(eq(users.id, agentId))).toEqual([]);
      expect((await ada.get<{ items: Ids[] }>(`/workspaces/${workspaceId}/agents`)).body).toEqual({
        items: [],
      });
      expect((await ada.delete(`/agents/${agentId}`)).status).toBe(404);
    });
  });
});
