import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { API_PREFIX, createApp } from "./app";
import { AUTH_PREFIX } from "./auth";
import type { Mail } from "./mail";
import { INVITATION_HEADER } from "./sign-ups";
import {
  fakeLog,
  hasTestDatabase,
  type Ids,
  TEST_AUTH,
  TEST_PASSWORD,
  type TestSession,
  type TestUser,
  testEmail,
  useRollbackClient,
} from "./testing";

describe.skipIf(!hasTestDatabase)("sign-ups by invitation only", () => {
  const withClient = useRollbackClient();

  /** An app on the test's transaction that takes only invited people. */
  function invitedOnly({ db }: TestSession) {
    const app = createApp({
      db,
      auth: { ...TEST_AUTH, signUps: "invited" },
      mailer: { send: async () => {} },
      log: fakeLog(),
    });
    return {
      signUp: async (email: string, code?: string) =>
        app.request(`${TEST_AUTH.publicUrl}${AUTH_PREFIX}/sign-up/email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(code !== undefined && { [INVITATION_HEADER]: code }),
          },
          body: JSON.stringify({ name: "Bob", email, password: TEST_PASSWORD }),
        }),
      signUpsNow: async () => {
        const about = await app.request(`${API_PREFIX}/about`);
        return ((await about.json()) as { signUps: string }).signUps;
      },
    };
  }

  /** Invites `email` and returns the invitation's id with the code emailed in its link. */
  async function invite(ada: TestUser, { mails }: TestSession, email: string) {
    const workspace = await ada.post<Ids>("/workspaces", { name: "Acme" });
    const members = `/workspaces/${workspace.body.id}`;
    const invitation = await ada.post<Ids>(`${members}/members`, { email, role: "member" });
    expect(invitation.status).toBe(202);
    return {
      path: `${members}/invitations/${invitation.body.id}`,
      code: codeIn(mails.findLast(({ to }) => to === email)),
    };
  }

  function codeIn(mail: Mail | undefined): string {
    const link = new URL(mail?.text.match(/http\S+\/sign-up\S+/)?.[0] ?? "");
    return link.searchParams.get("invitation") ?? "";
  }

  it("takes the address an invitation was sent to, with the code from its link", async () => {
    await withClient(async (ada, session) => {
      const { signUp, signUpsNow } = invitedOnly(session);
      const email = testEmail("bob");
      const { code } = await invite(ada, session, email);

      expect(await signUpsNow()).toBe("invited");
      expect((await signUp(email.toUpperCase(), code)).status).toBe(200);
    });
  });

  it("refuses everyone else the same way, whether or not they are invited", async () => {
    await withClient(async (ada, session) => {
      const { signUp } = invitedOnly(session);
      const email = testEmail("bob");
      const { code } = await invite(ada, session, email);

      const refused = [
        await signUp(testEmail("eve")),
        await signUp(testEmail("eve"), code),
        await signUp(email),
        await signUp(email, `${code}x`),
        await signUp(ada.email),
      ];

      const answers = await Promise.all(refused.map(async (response) => response.json()));
      expect(refused.map(({ status }) => status)).toEqual(refused.map(() => 403));
      expect(answers[0]).toMatchObject({ code: "INVITATION_NEEDED" });
      expect(answers).toEqual(answers.map(() => answers[0]));
    });
  });

  it("refuses the code of a canceled invitation", async () => {
    await withClient(async (ada, session) => {
      const { signUp } = invitedOnly(session);
      const email = testEmail("bob");
      const { path, code } = await invite(ada, session, email);
      expect((await ada.delete(path)).status).toBe(204);

      expect((await signUp(email, code)).status).toBe(403);
    });
  });

  it("is open until someone has an account", async () => {
    await withClient(async (_ada, session) => {
      // Hides the real table from this transaction, which other tests' users are in.
      await session.db.execute(sql`create temp table users (like public.users) on commit drop`);
      expect(await invitedOnly(session).signUpsNow()).toBe("open");
    });
  });
});
