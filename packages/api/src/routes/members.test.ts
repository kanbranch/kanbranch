import { invitations, users } from "@kanbranch/db";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { AUTH_PREFIX } from "../auth";
import {
  addAgent,
  addMember,
  hasTestDatabase,
  type Ids,
  seedBoard,
  TEST_AUTH,
  TEST_PASSWORD,
  type TestSession,
  type TestUser,
  testEmail,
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
        email: bob.email.toUpperCase(),
        role: "member",
      });
      expect(added).toMatchObject({
        status: 201,
        body: { userId: bob.userId, name: "Bob", email: bob.email, role: "member" },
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

  it("refuses people who are already members", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const path = `/workspaces/${workspaceId}/members`;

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

interface InvitationBody {
  readonly id: string;
  readonly email: string;
  readonly role: string;
  readonly createdBy?: { readonly id: string; readonly name: string };
}

describe.skipIf(!hasTestDatabase)("invitations", () => {
  const withClient = useRollbackClient();
  const INVITED = "You're invited to a workspace on KanBranch";

  async function workspaceOf(owner: TestUser): Promise<string> {
    return (await owner.post<Ids>("/workspaces", { name: "Acme" })).body.id;
  }

  function invite(by: TestUser, workspaceId: string, email: string, role = "member") {
    return by.post<InvitationBody>(`/workspaces/${workspaceId}/members`, { email, role });
  }

  async function invited(by: TestUser, workspaceId: string): Promise<string[]> {
    const { body } = await by.get<{ items: InvitationBody[] }>(
      `/workspaces/${workspaceId}/invitations`,
    );
    return body.items.map(({ email, role }) => `${email} ${role}`);
  }

  async function membersOf(by: TestUser, workspaceId: string): Promise<string[]> {
    const { body } = await by.get<{ items: MemberBody[] }>(`/workspaces/${workspaceId}/members`);
    return body.items.map(({ email, role }) => `${email} ${role}`);
  }

  function postAuth(session: TestSession, path: string, body: unknown): Promise<Response> {
    return session.fetch(
      new Request(`${TEST_AUTH.publicUrl}${AUTH_PREFIX}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  }

  /** Opens the last link emailed to `email` that confirms it, signed in with `cookie` if given. */
  async function openConfirmation(session: TestSession, email: string, cookie = ""): Promise<void> {
    const mail = session.mails.findLast(
      ({ to, subject }) => to === email && subject.startsWith("Confirm"),
    );
    const link = mail?.text.match(/http\S+\/api\/auth\/\S+/)?.[0] ?? "";
    const request = new Request(link, { headers: { Cookie: cookie } });
    expect((await session.fetch(request)).status).toBe(302);
  }

  /** Signs in to the account of `email` and confirms the address there. */
  async function confirmEmail(session: TestSession, email: string): Promise<void> {
    const signedIn = await postAuth(session, "/sign-in/email", { email, password: TEST_PASSWORD });
    const cookies = signedIn.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]);
    await openConfirmation(session, email, cookies.join("; "));
  }

  it("invites someone without an account, who joins once they confirm the address", async () => {
    await withClient(async (ada, session) => {
      const workspaceId = await workspaceOf(ada);
      const email = testEmail("bob");

      const answer = await invite(ada, workspaceId, email.toUpperCase(), "admin");
      expect(answer).toMatchObject({ status: 202, body: { email, role: "admin" } });
      expect(await invited(ada, workspaceId)).toEqual([`${email} admin`]);
      const mail = session.mails.find(({ subject }) => subject === INVITED);
      expect(mail?.to).toBe(email);
      expect(mail?.text).toContain(`\n${ada.email} invited you to the workspace "Acme"`);
      expect(mail?.text).toContain(`/sign-up?email=${encodeURIComponent(email)}`);

      await postAuth(session, "/sign-up/email", { name: "Bob", email, password: TEST_PASSWORD });
      // Anyone can sign up with any address.
      expect(await membersOf(ada, workspaceId)).toEqual([`${ada.email} owner`]);

      await confirmEmail(session, email);
      expect(await membersOf(ada, workspaceId)).toEqual([`${ada.email} owner`, `${email} admin`]);
      expect(await invited(ada, workspaceId)).toEqual([]);
    });
  });

  it("invites people whose account hasn't confirmed its email yet", async () => {
    await withClient(async (ada, session) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await session.signUp("Bob", { emailVerified: false });

      expect((await invite(ada, workspaceId, bob.email)).status).toBe(202);
      expect((await bob.get(`/workspaces/${workspaceId}`)).status).toBe(404);
      await confirmEmail(session, bob.email);

      expect((await bob.get(`/workspaces/${workspaceId}`)).status).toBe(200);
    });
  });

  it("keeps out someone who signed up with the invited address, though its owner opens the link", async () => {
    await withClient(async (ada, session) => {
      const workspaceId = await workspaceOf(ada);
      const squatter = await session.signUp("Bob", { emailVerified: false });
      await invite(ada, workspaceId, squatter.email, "admin");

      await openConfirmation(session, squatter.email);

      expect((await squatter.get(`/workspaces/${workspaceId}`)).status).toBe(404);
      expect(await invited(ada, workspaceId)).toEqual([`${squatter.email} admin`]);
    });
  });

  it("lets people in when they sign in, if the address was confirmed some other way", async () => {
    await withClient(async (ada, session) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await session.signUp("Bob", { emailVerified: false });
      await invite(ada, workspaceId, bob.email);
      await session.db.update(users).set({ emailVerified: true }).where(eq(users.id, bob.userId));

      await postAuth(session, "/sign-in/email", { email: bob.email, password: TEST_PASSWORD });

      expect((await bob.get(`/workspaces/${workspaceId}`)).status).toBe(200);
    });
  });

  it("renews an invitation sent again, and leaves expired ones out", async () => {
    await withClient(async (ada, session) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await session.signUp("Bob", { emailVerified: false });
      await invite(ada, workspaceId, bob.email);
      await invite(ada, workspaceId, bob.email, "admin");
      expect(await invited(ada, workspaceId)).toEqual([`${bob.email} admin`]);
      expect(session.mails.filter(({ subject }) => subject === INVITED)).toHaveLength(2);

      await session.db
        .update(invitations)
        .set({ expiresAt: sql`now() - interval '1 second'` })
        .where(eq(invitations.email, bob.email));
      expect(await invited(ada, workspaceId)).toEqual([]);
      await confirmEmail(session, bob.email);
      expect((await bob.get(`/workspaces/${workspaceId}`)).status).toBe(404);
    });
  });

  it("changes and cancels invitations, with roles up to the manager's own", async () => {
    await withClient(async (ada, session) => {
      const workspaceId = await workspaceOf(ada);
      const admin = await session.signUp("Cy");
      await addMember(ada, workspaceId, admin, "admin");
      const bob = await session.signUp("Bob", { emailVerified: false });
      const { id } = (await invite(ada, workspaceId, bob.email)).body;
      const path = `/workspaces/${workspaceId}/invitations/${id}`;

      expect((await admin.patch(path, { role: "owner" })).status).toBe(403);
      expect(await admin.patch(path, { role: "admin" })).toMatchObject({
        status: 200,
        body: { role: "admin" },
      });
      await ada.patch(path, { role: "owner" });
      expect((await admin.delete(path)).status).toBe(403);
      expect((await ada.delete(path)).status).toBe(204);
      expect((await ada.delete(path)).status).toBe(404);

      await confirmEmail(session, bob.email);
      expect((await bob.get(`/workspaces/${workspaceId}`)).status).toBe(404);
    });
  });

  it("revokes the tokens someone issued here when they are removed or demoted, if asked", async () => {
    await withClient(async (ada, { signUp, withToken }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "admin");
      const adas = await addAgent(ada, workspaceId, "admin", "Ada's");
      const bobs = await addAgent(bob, workspaceId, "admin", "Bob's");
      const elsewhere = await addAgent(bob, await workspaceOf(bob), "admin");
      const extra = await bob.post<{ secret: string }>(`/agents/${adas.agentId}/tokens`, {});
      const member = `/workspaces/${workspaceId}/members/${bob.userId}`;
      const works = async (secrets: string[]) => {
        const answers = [];
        for (const secret of secrets) {
          answers.push((await withToken(secret).get("/workspaces")).status === 200);
        }
        return answers;
      };
      const secrets = [adas.secret, bobs.secret, extra.body.secret, elsewhere.secret];

      expect((await ada.patch(member, { role: "member" })).status).toBe(200);
      expect(await works(secrets)).toEqual([true, true, true, true]);
      expect((await ada.patch(member, { role: "member", revokeTokens: true })).status).toBe(200);
      expect(await works(secrets)).toEqual([true, false, false, true]);

      await ada.patch(member, { role: "admin" });
      const again = await bob.post<{ secret: string }>(`/agents/${adas.agentId}/tokens`, {});
      expect((await ada.delete(`${member}?revokeTokens=maybe`)).status).toBe(400);
      expect((await ada.delete(`${member}?revokeTokens=true`)).status).toBe(204);
      expect(await works([adas.secret, again.body.secret, elsewhere.secret])).toEqual([
        true,
        false,
        true,
      ]);
    });
  });

  it("says who sent an invitation, and cancels those of someone removed or demoted, if asked", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "admin");
      const elsewhere = await workspaceOf(bob);
      const [adas, bobs] = [testEmail("cy"), testEmail("dee")];
      const sent = await invite(bob, workspaceId, bobs);
      expect(sent.body.createdBy).toEqual({ id: bob.userId, name: "Bob", kind: "person" });
      await invite(ada, workspaceId, adas);
      await invite(bob, elsewhere, bobs);
      const member = `/workspaces/${workspaceId}/members/${bob.userId}`;
      const senders = async () => {
        const { body } = await ada.get<{ items: InvitationBody[] }>(
          `/workspaces/${workspaceId}/invitations`,
        );
        return body.items.map(({ email, createdBy }) => [email, createdBy?.id]);
      };

      await ada.patch(member, { role: "member" });
      expect(await senders()).toEqual([
        [bobs, bob.userId],
        [adas, ada.userId],
      ]);
      await ada.patch(member, { role: "member", cancelInvitations: true });
      expect(await senders()).toEqual([[adas, ada.userId]]);

      await ada.patch(member, { role: "admin" });
      await invite(bob, workspaceId, bobs);
      expect((await ada.delete(`${member}?cancelInvitations=true`)).status).toBe(204);
      expect(await senders()).toEqual([[adas, ada.userId]]);
      expect(await invited(bob, elsewhere)).toEqual([`${bobs} member`]);
    });
  });

  it("counts every try to add someone, as each tells whether an address has an account", async () => {
    await withClient(async (ada, { signUp }) => {
      const workspaceId = await workspaceOf(ada);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "admin");
      const statuses = [];
      for (let tries = 0; tries < 50; tries++) {
        statuses.push((await invite(bob, workspaceId, ada.email)).status);
      }
      expect(new Set(statuses)).toEqual(new Set([409]));

      expect((await invite(bob, workspaceId, ada.email)).status).toBe(429);
      expect((await invite(ada, workspaceId, bob.email)).status).toBe(409);
    });
  });

  it("lets only managers with a confirmed email invite", async () => {
    await withClient(async (ada, session) => {
      const workspaceId = await workspaceOf(ada);
      const member = await session.signUp("Cy");
      await addMember(ada, workspaceId, member, "member");
      const agent = session.withToken((await addAgent(ada, workspaceId, "admin")).secret);
      const body = { email: testEmail("bob"), role: "member" };

      expect((await invite(member, workspaceId, body.email)).status).toBe(403);
      expect((await member.get(`/workspaces/${workspaceId}/invitations`)).status).toBe(403);
      expect((await agent.post(`/workspaces/${workspaceId}/members`, body)).status).toBe(403);

      const unconfirmed = await session.signUp("Dee", { emailVerified: false });
      const own = await workspaceOf(unconfirmed);
      expect(await invite(unconfirmed, own, body.email)).toMatchObject({
        status: 403,
        body: { detail: expect.stringContaining("Confirm your own email") },
      });
      expect(session.mails.some(({ subject }) => subject === INVITED)).toBe(false);
    });
  });
});
