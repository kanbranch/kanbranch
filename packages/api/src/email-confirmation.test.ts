import { users } from "@kanbranch/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { API_PREFIX, createApp } from "./app";
import { AUTH_PREFIX } from "./auth";
import { EMAIL_TOKEN_HEADER } from "./email-confirmation";
import type { Mail } from "./mail";
import {
  addAgent,
  fakeLog,
  hasTestDatabase,
  type Ids,
  TEST_AUTH,
  TEST_PASSWORD,
  type TestSession,
  testEmail,
  useRollbackClient,
} from "./testing";

describe.skipIf(!hasTestDatabase)("required email confirmation", () => {
  const withClient = useRollbackClient();

  /** An app on the test's transaction where signing in takes a confirmed email. */
  function confirmedOnly({ db }: TestSession) {
    const mails: Mail[] = [];
    const app = createApp({
      db,
      auth: { ...TEST_AUTH, emailConfirmation: "required" },
      mailer: {
        send: async (mail) => {
          mails.push(mail);
        },
      },
      log: fakeLog(),
    });
    async function post(path: string, body: object, headers: Record<string, string> = {}) {
      const response = await app.request(`${TEST_AUTH.publicUrl}${AUTH_PREFIX}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
      });
      const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]);
      return { status: response.status, body: await response.json(), cookie: cookies.join("; ") };
    }
    return {
      mails,
      signUp: (email: string, { name = "Bob", password = TEST_PASSWORD } = {}) =>
        post("/sign-up/email", { name, email, password }),
      signIn: (email: string, { password = TEST_PASSWORD, token = "" } = {}) =>
        post("/sign-in/email", { email, password }, token ? { [EMAIL_TOKEN_HEADER]: token } : {}),
      /** Opens the last link emailed to `email`, signed out, and returns the page it leads to. */
      openLink: async (email: string) => {
        const text = mails.findLast(({ to }) => to === email)?.text ?? "";
        const response = await app.request(text.match(/http\S+\/verify-email\S+/)?.[0] ?? "");
        return new URL(response.headers.get("Location") ?? "");
      },
      workspacesWith: async (cookie: string) =>
        (await app.request(`${API_PREFIX}/workspaces`, { headers: { Cookie: cookie } })).status,
    };
  }

  it("signs people in once they open the link and give their password", async () => {
    await withClient(async (ada, session) => {
      const { mails, signUp, signIn, openLink, workspacesWith } = confirmedOnly(session);
      const email = testEmail("bob");
      const workspace = (await ada.post<Ids>("/workspaces", { name: "Acme" })).body.id;
      await ada.post(`/workspaces/${workspace}/members`, { email, role: "member" });

      const signedUp = await signUp(email);
      expect(signedUp).toMatchObject({ status: 200, body: { token: null }, cookie: "" });
      expect(mails.at(-1)?.text).toContain("sign in with your password");

      const page = await openLink(email);
      expect(page.pathname).toBe("/confirm-email");
      expect(page.searchParams.get("email")).toBe(email);
      const token = page.searchParams.get("token") ?? "";
      const signedIn = await signIn(email, { token });
      expect(signedIn.status).toBe(200);
      expect(await workspacesWith(signedIn.cookie)).toBe(200);
      const { body } = await ada.get<{ items: { email: string }[] }>(
        `/workspaces/${workspace}/members`,
      );
      expect(body.items.map((member) => member.email)).toContain(email);
      expect((await signIn(email)).status).toBe(200);
    });
  });

  it("answers sign-ups and sign-ins alike whether or not the address had an account", async () => {
    await withClient(async (ada, session) => {
      const { mails, signUp, signIn } = confirmedOnly(session);
      const free = testEmail("free");
      const password = "another password";

      const answers = [];
      for (const email of [free, ada.email]) {
        answers.push([
          await signUp(email, { name: "x".repeat(300) }),
          await signUp(email, { password }),
          await signIn(email, { password }),
        ]);
      }

      expect(answers[0]).toEqual(answers[1]);
      expect(answers[0]?.map(({ status }) => status)).toEqual([400, 200, 401]);
      expect(mails.map(({ to, subject }) => [to, subject])).toEqual([
        [free, "Confirm your email for KanBranch"],
        [free, "Confirm your email for KanBranch"],
        [ada.email, "You already have a KanBranch account"],
      ]);
    });
  });

  it("confirms nothing without the account's password, or with another account's link", async () => {
    await withClient(async (_ada, session) => {
      const { signUp, signIn, openLink } = confirmedOnly(session);
      const [bob, eve] = [testEmail("bob"), testEmail("eve")];
      await signUp(bob);
      await signUp(eve);
      const tokenOf = async (email: string) =>
        (await openLink(email)).searchParams.get("token") ?? "";
      const token = await tokenOf(bob);

      expect((await signIn(bob, { token, password: "a wrong password" })).status).toBe(401);
      expect((await signIn(bob, { token: await tokenOf(eve) })).status).toBe(401);
      expect((await signIn(bob, { token: `${token}x` })).status).toBe(401);
      const [row] = await session.db.select().from(users).where(eq(users.email, bob));
      expect(row?.emailVerified).toBe(false);
    });
  });

  it("emails nobody when someone signs up with an agent's made-up address", async () => {
    await withClient(async (ada, session) => {
      const { mails, signUp } = confirmedOnly(session);
      const workspace = (await ada.post<Ids>("/workspaces", { name: "Acme" })).body.id;
      const { agentId } = await addAgent(ada, workspace, "member");
      const [agent] = await session.db.select().from(users).where(eq(users.id, agentId));

      expect((await signUp(agent?.email ?? "")).status).toBe(200);
      expect(mails).toEqual([]);
    });
  });
});
