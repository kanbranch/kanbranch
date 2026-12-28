import { accounts, sessions, users } from "@kanbranch/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { AUTH_PREFIX } from "./auth";
import { type FakeOidcProvider, startFakeOidcProvider } from "./fake-oidc-provider";
import type { Mail } from "./mail";
import {
  addAgent,
  fakeLog,
  hasTestDatabase,
  seedBoard,
  TEST_AUTH,
  type TestSession,
  testEmail,
  useRollbackClient,
} from "./testing";

const HOME = `${TEST_AUTH.publicUrl}/`;
const SIGN_IN_PAGE = `${TEST_AUTH.publicUrl}/sign-in`;

/** What a browser has once the provider sent it back. */
interface Arrival {
  /** The page it lands on. */
  readonly page: string;
  /** The status `/api/v1/workspaces` answers with its cookies. */
  readonly apiStatus: number;
}

describe.skipIf(!hasTestDatabase)("signing in through an OIDC provider", () => {
  const withClient = useRollbackClient();
  let provider: FakeOidcProvider;

  beforeEach(async () => {
    provider = await startFakeOidcProvider();
  });

  afterEach(async () => {
    await provider.close();
  });

  /** An app with the provider on the test's transaction, and a browser to sign in with. */
  function withProvider({ db }: TestSession) {
    const mails: Mail[] = [];
    const app = createApp({
      db,
      auth: { ...TEST_AUTH, oidc: provider.settings },
      mailer: { send: async (mail) => void mails.push(mail) },
      log: fakeLog(),
    });

    /** Follows a sign-in from the button to the page it ends on, as a new browser. */
    async function signIn(): Promise<Arrival> {
      const cookies = new Map<string, string>();
      const send = async (url: string, init: RequestInit = {}): Promise<Response> => {
        const headers = new Headers(init.headers);
        headers.set("Cookie", [...cookies].map((pair) => pair.join("=")).join("; "));
        const response = await app.request(url, { ...init, headers });
        for (const cookie of response.headers.getSetCookie()) {
          const [name = "", value = ""] = (cookie.split(";", 1)[0] ?? "").split(/=(.*)/s);
          cookies.set(name, value);
        }
        return response;
      };
      const start = await send(`${TEST_AUTH.publicUrl}${AUTH_PREFIX}/sign-in/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "oidc",
          callbackURL: HOME,
          errorCallbackURL: SIGN_IN_PAGE,
        }),
      });
      expect(start.status).toBe(200);
      const { url } = (await start.json()) as { url: string };
      const atProvider = await fetch(url, { redirect: "manual" });
      const back = await send(atProvider.headers.get("Location") ?? "");
      expect(back.status).toBe(302);
      return {
        page: back.headers.get("Location") ?? "",
        apiStatus: (await send(`${TEST_AUTH.publicUrl}/api/v1/workspaces`)).status,
      };
    }
    return { signIn, mails };
  }

  async function userWithEmail({ db }: TestSession, email: string) {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async function accountsOf({ db }: TestSession, userId: string) {
    return db.select().from(accounts).where(eq(accounts.userId, userId));
  }

  it("signs up a new person, whose email counts as confirmed when the provider says so", async () => {
    await withClient(async (_ada, session) => {
      const { signIn, mails } = withProvider(session);
      const email = testEmail("grace");
      provider.signsIn({ sub: "grace", email, email_verified: true, name: "Grace" });

      expect(await signIn()).toEqual({ page: HOME, apiStatus: 200 });

      const user = await userWithEmail(session, email);
      expect(user).toMatchObject({ name: "Grace", emailVerified: true });
      expect(mails).toEqual([]);
      // The provider's tokens are of no use here, so none stays behind.
      expect(await accountsOf(session, user?.id ?? "")).toEqual([
        expect.objectContaining({
          providerId: "oidc",
          accountId: `${provider.settings.issuer}#grace`,
          accessToken: null,
          refreshToken: null,
          idToken: null,
          password: null,
        }),
      ]);
    });
  });

  it("knows a person again by their subject, whatever their email is now", async () => {
    await withClient(async (_ada, session) => {
      const { signIn } = withProvider(session);
      const email = testEmail("grace");
      provider.signsIn({ sub: "grace", email, email_verified: true, name: "Grace" });
      await signIn();
      const moved = testEmail("grace-moved");
      provider.signsIn({ sub: "grace", email: moved, email_verified: true, name: "Grace" });

      expect(await signIn()).toEqual({ page: HOME, apiStatus: 200 });

      expect(await userWithEmail(session, moved)).toBeUndefined();
      const user = await userWithEmail(session, email);
      expect(await accountsOf(session, user?.id ?? "")).toMatchObject([
        { accessToken: null, idToken: null },
      ]);
    });
  });

  it("asks the provider for what its token leaves out", async () => {
    await withClient(async (_ada, session) => {
      const { signIn } = withProvider(session);
      const email = testEmail("grace");
      provider.signsIn(
        { sub: "grace", email, email_verified: true, name: "Grace" },
        { onlyUserInfo: true },
      );

      expect(await signIn()).toEqual({ page: HOME, apiStatus: 200 });

      expect(await userWithEmail(session, email)).toMatchObject({
        name: "Grace",
        emailVerified: true,
      });
    });
  });

  it("makes a name the provider gives fit an account", async () => {
    await withClient(async (_ada, session) => {
      const { signIn } = withProvider(session);
      const email = testEmail("grace");
      provider.signsIn({ sub: "grace", email, name: `Grace\n\n${"x".repeat(1000)}` });

      expect(await signIn()).toEqual({ page: HOME, apiStatus: 200 });

      const user = await userWithEmail(session, email);
      expect(user?.name).toMatch(/^Grace x+$/);
      expect(user?.name).toHaveLength(200);
    });
  });

  it("emails a link to confirm an address the provider doesn't vouch for", async () => {
    await withClient(async (_ada, session) => {
      const { signIn, mails } = withProvider(session);
      const email = testEmail("grace");
      provider.signsIn({ sub: "grace", email, preferred_username: "grace.h" });

      expect(await signIn()).toEqual({ page: HOME, apiStatus: 200 });

      expect(await userWithEmail(session, email)).toMatchObject({
        name: "grace.h",
        emailVerified: false,
      });
      expect(mails).toMatchObject([{ to: email, subject: "Confirm your email for KanBranch" }]);
      expect(mails[0]?.text).toContain(encodeURIComponent(`${TEST_AUTH.publicUrl}/confirm-email`));
    });
  });

  it("joins an account with the same email only when both sides confirmed it", async () => {
    await withClient(async (ada, session) => {
      const { signIn } = withProvider(session);
      const refused = { page: `${SIGN_IN_PAGE}?error=account_not_linked`, apiStatus: 401 };

      provider.signsIn({ sub: "ada", email: ada.email, email_verified: false });
      expect(await signIn()).toEqual(refused);

      // Someone may have signed up with an address that isn't theirs.
      const squatter = await session.signUp("Squatter", { emailVerified: false });
      provider.signsIn({ sub: "owner", email: squatter.email, email_verified: true });
      expect(await signIn()).toEqual(refused);
      expect(await accountsOf(session, squatter.userId)).toHaveLength(1);

      provider.signsIn({ sub: "ada", email: ada.email, email_verified: true, name: "Other" });
      expect(await signIn()).toEqual({ page: HOME, apiStatus: 200 });
      const providers = (await accountsOf(session, ada.userId)).map((row) => row.providerId);
      expect(providers.toSorted()).toEqual(["credential", "oidc"]);
      expect(await userWithEmail(session, ada.email)).toMatchObject({ name: "Ada" });
    });
  });

  it("never lets anyone in as an agent, even with its email", async () => {
    await withClient(async (ada, session) => {
      const { signIn } = withProvider(session);
      const { workspaceId } = await seedBoard(ada);
      const { agentId } = await addAgent(ada, workspaceId, "admin");
      const [agent] = await session.db.select().from(users).where(eq(users.id, agentId));
      const email = agent?.email ?? "";
      provider.signsIn({ sub: "robot", email, email_verified: true });

      expect(await signIn()).toMatchObject({ apiStatus: 401 });

      // Not even if its made-up address passed for a confirmed one.
      await session.db.update(users).set({ emailVerified: true }).where(eq(users.id, agentId));
      expect(await signIn()).toEqual({
        page: `${SIGN_IN_PAGE}?error=unable_to_link_account`,
        apiStatus: 401,
      });
      expect(await accountsOf(session, agentId)).toEqual([]);
      expect(await session.db.select().from(sessions).where(eq(sessions.userId, agentId))).toEqual(
        [],
      );
    });
  });

  it("goes back to the sign-in page when the provider lets nobody in", async () => {
    await withClient(async (_ada, session) => {
      const { signIn } = withProvider(session);
      provider.signsIn(null);
      expect(await signIn()).toEqual({
        page: `${SIGN_IN_PAGE}?error=access_denied`,
        apiStatus: 401,
      });

      provider.signsIn({ sub: "nameless" });
      expect(await signIn()).toMatchObject({
        page: `${SIGN_IN_PAGE}?error=email_not_found`,
        apiStatus: 401,
      });

      provider.forgeTokens();
      const email = testEmail("mallory");
      provider.signsIn({ sub: "mallory", email, email_verified: true });
      expect(await signIn()).toMatchObject({ apiStatus: 401 });
      expect(await userWithEmail(session, email)).toBeUndefined();
    });
  });
});
