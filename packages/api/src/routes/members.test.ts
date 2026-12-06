import { describe, expect, it } from "vitest";
import {
  addMember,
  hasTestDatabase,
  type Ids,
  seedBoard,
  type TestUser,
  useRollbackClient,
} from "../testing";

interface MemberBody {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly role: string;
}

describe.skipIf(!hasTestDatabase)("member routes", () => {
  const withClient = useRollbackClient();

  async function workspaceOf(owner: TestUser): Promise<string> {
    return (await owner.post<Ids>("/workspaces", { name: "Acme" })).body.id;
  }

  it("adds people by email in any case, and lists them in the order they joined", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");

      const added = await ada.post(`/workspaces/${workspaceId}/members`, {
        email: "BOB@example.com",
        role: "member",
      });
      expect(added).toMatchObject({
        status: 201,
        body: { userId: bob.userId, name: "Bob", email: "bob@example.com", role: "member" },
      });

      const listed = await bob.get<{ items: MemberBody[] }>(`/workspaces/${workspaceId}/members`);
      expect(listed.body.items.map(({ name, role }) => ({ name, role }))).toEqual([
        { name: "Ada", role: "owner" },
        { name: "Bob", role: "member" },
      ]);
    });
  });

  it("gives a new member the workspace's boards", async () => {
    await withClient(async (ada, { signUp }) => {
      const { workspaceId, boardId } = await seedBoard(ada);
      const bob = await signUp("Bob");
      expect((await bob.get(`/boards/${boardId}`)).status).toBe(404);

      await addMember(ada, workspaceId, bob, "member");

      expect((await bob.get(`/boards/${boardId}`)).status).toBe(200);
      const card = await bob.post(`/boards/${boardId}/cards`, {
        title: "From Bob",
        columnId: (await bob.get<{ columns: Ids[] }>(`/boards/${boardId}`)).body.columns[0]?.id,
      });
      expect(card.status).toBe(201);
    });
  });

  it("refuses unknown emails and people who are already members", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const path = `/workspaces/${workspaceId}/members`;

      const unknown = await ada.post(path, { email: "nobody@example.com", role: "member" });
      expect(unknown).toMatchObject({ status: 400, body: { issues: [{ path: "email" }] } });

      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "admin");
      const again = await ada.post(path, { email: bob.email, role: "member" });
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ detail: expect.stringContaining("as admin") });

      const self = await ada.post(path, { email: ada.email, role: "member" });
      expect(self.status).toBe(409);
    });
  });

  it("lets admins manage admins and members, but not owners", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const admin = await signUp("Bob");
      const newcomer = await signUp("Cy");
      await addMember(ada, workspaceId, admin, "admin");
      const members = `/workspaces/${workspaceId}/members`;

      const asOwner = await admin.post(members, { email: newcomer.email, role: "owner" });
      expect(asOwner.status).toBe(403);
      expect(asOwner.body).toMatchObject({ detail: expect.stringContaining("admin, member") });

      expect((await admin.post(members, { email: newcomer.email, role: "admin" })).status).toBe(
        201,
      );
      expect((await admin.patch(`${members}/${newcomer.userId}`, { role: "member" })).status).toBe(
        200,
      );
      expect((await admin.patch(`${members}/${ada.userId}`, { role: "member" })).status).toBe(403);
      expect((await admin.delete(`${members}/${ada.userId}`)).status).toBe(403);
      expect((await admin.delete(`${members}/${newcomer.userId}`)).status).toBe(204);
    });
  });

  it("lets plain members only leave", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");
      const cy = await signUp("Cy");
      await addMember(ada, workspaceId, bob, "member");
      await addMember(ada, workspaceId, cy, "member");
      const members = `/workspaces/${workspaceId}/members`;

      expect((await bob.post(members, { email: "dee@example.com", role: "member" })).status).toBe(
        403,
      );
      expect((await bob.patch(`${members}/${cy.userId}`, { role: "admin" })).status).toBe(403);
      expect((await bob.patch(`${members}/${bob.userId}`, { role: "admin" })).status).toBe(403);
      expect((await bob.delete(`${members}/${cy.userId}`)).status).toBe(403);

      expect((await bob.delete(`${members}/${bob.userId}`)).status).toBe(204);
      expect((await bob.get(`/workspaces/${workspaceId}`)).status).toBe(404);
    });
  });

  it("always keeps an owner", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "admin");
      const adaPath = `/workspaces/${workspaceId}/members/${ada.userId}`;

      const demoted = await ada.patch(adaPath, { role: "admin" });
      expect(demoted.status).toBe(409);
      expect(demoted.body).toMatchObject({ detail: expect.stringContaining("last owner") });
      expect((await ada.delete(adaPath)).status).toBe(409);

      expect(
        (await ada.patch(`/workspaces/${workspaceId}/members/${bob.userId}`, { role: "owner" }))
          .status,
      ).toBe(200);
      expect((await ada.patch(adaPath, { role: "member" })).body).toMatchObject({
        role: "member",
      });
      expect((await bob.delete(`/workspaces/${workspaceId}/members/${bob.userId}`)).status).toBe(
        409,
      );
    });
  });

  it("answers 404 for someone who is not a member", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");
      const path = `/workspaces/${workspaceId}/members/${bob.userId}`;

      expect((await ada.patch(path, { role: "admin" })).status).toBe(404);
      expect((await ada.delete(path)).status).toBe(404);
    });
  });
});
