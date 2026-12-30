import { accounts, users, verifications } from "@kanbranch/db";
import { hashPassword as formerHash } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { AUTH_PREFIX } from "./auth";
import { type RequestHandler, SignInError, signIn } from "./in-process-client";
import type { Mail } from "./mail";
import {
  addAgent,
  hasTestDatabase,
  type Ids,
  TEST_AUTH,
  TEST_PASSWORD,
  type TestSession,
  testEmail,
  useRollbackClient,
} from "./testing";

const RESET_SUBJECT = "Reset your KanBranch password";
const CONFIRM_SUBJECT = "Confirm your email for KanBranch";
const APPROVE_SUBJECT = "Approve your new email for KanBranch";
const NEW_EMAIL_SUBJECT = "Confirm your new email for KanBranch";
const CONFIRM_PAGE = `${TEST_AUTH.publicUrl}/confirm-email`;
const RESET_PAGE = `${TEST_AUTH.publicUrl}/reset-password`;
const NEW_PASSWORD = "a new password, long enough";

/** The app behind a test session, for the clients that sign in. */
function appOf({ fetch }: TestSession): RequestHandler {
  return { request: (path, init) => fetch(new Request(`${TEST_AUTH.publicUrl}${path}`, init)) };
}

/** The emails the app sent with `subject`, oldest first. */
function mailsAbout({ mails }: TestSession, subject: string): Mail[] {
  return mails.filter((mail) => mail.subject === subject);
}

/** Posts to a Better Auth endpoint, signed in with `cookie` when given. */
async function postAuth(
  session: TestSession,
  path: string,
  body: unknown,
  cookie?: string,
): Promise<Response> {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (cookie !== undefined) {
    headers.set("Cookie", cookie);
  }
  return session.fetch(
    new Request(`${TEST_AUTH.publicUrl}${AUTH_PREFIX}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

/** Signs in as `email` and returns the session's cookie, for Better Auth's own endpoints. */
async function sessionCookie(
  session: TestSession,
  email: string,
  password = TEST_PASSWORD,
): Promise<string> {
  const response = await postAuth(session, "/sign-in/email", { email, password });
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";", 1)[0])
    .join("; ");
}

/**
 * Opens the link in an email, as a browser would, signed in with `cookie` when given, and
 * returns where it leads.
 */
async function openLink(
  session: TestSession,
  mail: Mail | undefined,
  cookie?: string,
): Promise<URL> {
  const link = mail?.text.match(/https?:\/\/\S+\/api\/auth\/\S+/)?.[0];
  expect(link).toBeDefined();
  const response = await session.fetch(
    new Request(link ?? "", {
      redirect: "manual",
      ...(cookie !== undefined && { headers: { Cookie: cookie } }),
    }),
  );
  expect(response.status).toBe(302);
  return new URL(response.headers.get("Location") ?? "", TEST_AUTH.publicUrl);
}

async function requestReset(session: TestSession, email: string): Promise<Response> {
  return postAuth(session, "/request-password-reset", { email, redirectTo: RESET_PAGE });
}

/** Opens the reset link emailed last, and returns the token it hands the web app. */
async function resetToken(session: TestSession): Promise<string> {
  const target = await openLink(session, mailsAbout(session, RESET_SUBJECT).at(-1));
  expect(`${target.origin}${target.pathname}`).toBe(RESET_PAGE);
  return target.searchParams.get("token") ?? "";
}

describe.skipIf(!hasTestDatabase)("password reset", () => {
  const withClient = useRollbackClient();

  it("emails a link that sets a new password and signs the account out everywhere", async () => {
    await withClient(async (ada, session) => {
      expect((await requestReset(session, ada.email)).status).toBe(200);

      const mails = mailsAbout(session, RESET_SUBJECT);
      expect(mails.map(({ to }) => to)).toEqual([ada.email]);
      const token = await resetToken(session);

      const reset = await postAuth(session, "/reset-password", {
        token,
        newPassword: NEW_PASSWORD,
      });
      expect(reset.status).toBe(200);

      expect((await ada.get("/workspaces")).status).toBe(401);
      const app = appOf(session);
      await expect(signIn(app, { email: ada.email, password: TEST_PASSWORD })).rejects.toThrow(
        SignInError,
      );
      const signedIn = await signIn(app, { email: ada.email, password: NEW_PASSWORD });
      expect((await signedIn.get("/workspaces")).status).toBe(200);
    });
  });

  it("takes each link once", async () => {
    await withClient(async (ada, session) => {
      await requestReset(session, ada.email);
      const token = await resetToken(session);
      await postAuth(session, "/reset-password", { token, newPassword: NEW_PASSWORD });

      const again = await postAuth(session, "/reset-password", {
        token,
        newPassword: "yet another password",
      });
      expect(again.status).toBe(400);
    });
  });

  it("stores the token hashed, and takes nothing the database holds as one", async () => {
    await withClient(async (ada, session) => {
      await requestReset(session, ada.email);
      const token = await resetToken(session);
      const [user] = await session.db.select().from(users).where(eq(users.email, ada.email));
      const rows = await session.db
        .select()
        .from(verifications)
        .where(eq(verifications.value, user?.id ?? ""));

      expect(rows).toHaveLength(1);
      expect(JSON.stringify(rows)).not.toContain(token);
      const stored = rows[0]?.identifier ?? "";
      for (const guess of [stored, stored.slice(stored.indexOf(":") + 1)]) {
        const reset = await postAuth(session, "/reset-password", {
          token: guess,
          newPassword: NEW_PASSWORD,
        });
        expect(reset.status).toBe(400);
      }
    });
  });

  it("answers the same for an email without an account, and sends nothing", async () => {
    await withClient(async (_ada, session) => {
      const response = await requestReset(session, "nobody@example.com");

      expect(response.status).toBe(200);
      expect(mailsAbout(session, RESET_SUBJECT)).toEqual([]);
    });
  });

  it("gives agents no link, so they never get a password", async () => {
    await withClient(async (ada, session) => {
      const workspace = await ada.post<Ids>("/workspaces", { name: "Acme" });
      const { agentId } = await addAgent(ada, workspace.body.id, "member");
      const [agent] = await session.db.select().from(users).where(eq(users.id, agentId));

      const response = await requestReset(session, agent?.email ?? "");

      expect(response.status).toBe(200);
      expect(mailsAbout(session, RESET_SUBJECT)).toEqual([]);
      const tokens = await session.db
        .select()
        .from(verifications)
        .where(eq(verifications.value, agentId));
      expect(tokens).toEqual([]);
    });
  });
});

describe.skipIf(!hasTestDatabase)("password hashes", () => {
  const withClient = useRollbackClient();

  it("made with other settings are made again on signing in, and only then", async () => {
    await withClient(async (ada, session) => {
      const { db } = session;
      const ownAccount = eq(accounts.userId, ada.userId);
      const storedHash = async () =>
        (await db.select().from(accounts).where(ownAccount))[0]?.password;
      const former = await formerHash(TEST_PASSWORD);
      await db.update(accounts).set({ password: former }).where(ownAccount);

      const wrong = await postAuth(session, "/sign-in/email", { email: ada.email, password: "no" });
      expect(wrong.status).toBe(401);
      expect(await storedHash()).toBe(former);

      await sessionCookie(session, ada.email);
      const renewed = await storedHash();
      expect(renewed).toMatch(/^scrypt:/);

      await sessionCookie(session, ada.email);
      expect(await storedHash()).toBe(renewed);
    });
  });
});

describe.skipIf(!hasTestDatabase)("wrong passwords", () => {
  const withClient = useRollbackClient();

  /** Signs in as `email` `times` times, one after another, and returns the statuses. */
  async function guess(session: TestSession, email: string, times: number): Promise<number[]> {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < times; attempt++) {
      const body = { email, password: `wrong ${attempt}` };
      statuses.push((await postAuth(session, "/sign-in/email", body)).status);
    }
    return statuses;
  }

  it("make the next try wait, whether or not the email has an account", async () => {
    await withClient(async (ada, session) => {
      for (const email of [ada.email, testEmail("nobody")]) {
        expect(await guess(session, email, 6)).toEqual([401, 401, 401, 401, 401, 429]);
        const right = await postAuth(session, "/sign-in/email", {
          email: email.toUpperCase(),
          password: TEST_PASSWORD,
        });
        expect(right.status).toBe(429);
        expect(await right.json()).toMatchObject({
          code: "TOO_MANY_WRONG_PASSWORDS",
          message: expect.stringMatching(/Try again in \d seconds/),
        });
      }
    });
  });

  it("from others don't keep out a browser that signed in before", async () => {
    await withClient(async (ada, session) => {
      const cookie = await sessionCookie(session, ada.email);
      await guess(session, ada.email, 6);

      const signIn = (email: string) =>
        postAuth(session, "/sign-in/email", { email, password: TEST_PASSWORD }, cookie);
      expect((await signIn(ada.email)).status).toBe(200);

      const bob = await session.signUp("Bob");
      await guess(session, bob.email, 6);
      expect((await signIn(bob.email)).status).toBe(429);
    });
  });
});

describe.skipIf(!hasTestDatabase)("account names", () => {
  const withClient = useRollbackClient();
  const BAIT = "you won, visit evil.example";

  it("refuses names with line breaks, long ones and empty ones, new or changed", async () => {
    await withClient(async (ada, session) => {
      const cookie = await sessionCookie(session, ada.email);
      for (const name of [`Eve\n\n${BAIT}`, "x".repeat(201), " "]) {
        const email = testEmail("eve");
        const signUp = await postAuth(session, "/sign-up/email", {
          name,
          email,
          password: TEST_PASSWORD,
        });
        const change = await postAuth(session, "/update-user", { name }, cookie);

        for (const response of [signUp, change]) {
          expect(response.status).toBe(400);
          expect(await response.json()).toMatchObject({ code: "INVALID_NAME" });
        }
        expect(session.mails.filter(({ to }) => to === email)).toEqual([]);
      }
      expect((await postAuth(session, "/update-user", { name: " Ada L. " }, cookie)).status).toBe(
        200,
      );
      const [user] = await session.db.select().from(users).where(eq(users.email, ada.email));
      expect(user?.name).toBe("Ada L.");
    });
  });

  it("leaves names out of emails to addresses nobody confirmed", async () => {
    await withClient(async (ada, session) => {
      const victim = testEmail("victim");
      await postAuth(session, "/sign-up/email", {
        name: BAIT,
        email: victim,
        password: TEST_PASSWORD,
      });
      await requestReset(session, victim);

      const cookie = await sessionCookie(session, ada.email);
      await postAuth(session, "/update-user", { name: BAIT }, cookie);
      const { body } = await ada.post<Ids>("/workspaces", { name: "Acme" });
      const invited = testEmail("invited");
      await ada.post(`/workspaces/${body.id}/members`, { email: invited, role: "member" });
      const newEmail = testEmail("new");
      await postAuth(session, "/change-email", { newEmail, callbackURL: CONFIRM_PAGE }, cookie);
      await openLink(session, mailsAbout(session, APPROVE_SUBJECT).at(-1), cookie);

      const toStrangers = session.mails.filter(({ to }) => to !== ada.email);
      expect(toStrangers.map(({ to }) => to)).toEqual([victim, victim, invited, newEmail]);
      for (const { text } of toStrangers) {
        expect(text).not.toContain(BAIT);
      }

      await requestReset(session, ada.email);
      expect(mailsAbout(session, RESET_SUBJECT).at(-1)?.text).toContain(`Hello ${BAIT},`);
    });
  });
});

describe.skipIf(!hasTestDatabase)("email confirmation", () => {
  const withClient = useRollbackClient();

  async function isConfirmed(session: TestSession, userId: string): Promise<boolean> {
    const [user] = await session.db.select().from(users).where(eq(users.id, userId));
    return user?.emailVerified ?? false;
  }

  it("emails each new account a link that confirms its email", async () => {
    await withClient(async (_ada, session) => {
      const grace = await session.signUp("Grace", { emailVerified: false });

      const [mail, ...others] = mailsAbout(session, CONFIRM_SUBJECT).filter(
        ({ to }) => to === grace.email,
      );
      expect(others).toEqual([]);
      expect(await isConfirmed(session, grace.userId)).toBe(false);

      const cookie = await sessionCookie(session, grace.email);
      expect((await openLink(session, mail, cookie)).href).toBe(CONFIRM_PAGE);

      expect(await isConfirmed(session, grace.userId)).toBe(true);
    });
  });

  it("confirms nothing unless signed in to the link's account", async () => {
    await withClient(async (ada, session) => {
      const squatter = await session.signUp("Grace", { emailVerified: false });
      const mail = mailsAbout(session, CONFIRM_SUBJECT).find(({ to }) => to === squatter.email);

      expect((await openLink(session, mail)).href).toBe(`${CONFIRM_PAGE}?error=SIGN_IN_FIRST`);
      const others = await sessionCookie(session, ada.email);
      expect((await openLink(session, mail, others)).href).toBe(
        `${CONFIRM_PAGE}?error=INVALID_USER`,
      );

      expect(await isConfirmed(session, squatter.userId)).toBe(false);
    });
  });

  it("lets an address's owner take over an account someone else made with it", async () => {
    await withClient(async (_ada, session) => {
      const squatter = await session.signUp("Grace", { emailVerified: false });
      await requestReset(session, squatter.email);
      const token = await resetToken(session);
      await postAuth(session, "/reset-password", { token, newPassword: NEW_PASSWORD });
      expect((await squatter.get("/workspaces")).status).toBe(401);

      const cookie = await sessionCookie(session, squatter.email, NEW_PASSWORD);
      const mail = mailsAbout(session, CONFIRM_SUBJECT).find(({ to }) => to === squatter.email);
      await openLink(session, mail, cookie);

      expect(await isConfirmed(session, squatter.userId)).toBe(true);
    });
  });

  it("leaves an invalid link to Better Auth, which says so", async () => {
    await withClient(async (_ada, session) => {
      const link = `${TEST_AUTH.publicUrl}${AUTH_PREFIX}/verify-email?token=nonsense&callbackURL=%2Fconfirm-email`;
      const response = await session.fetch(new Request(link, { redirect: "manual" }));

      expect(response.headers.get("Location")).toBe("/confirm-email?error=INVALID_TOKEN");
    });
  });

  it("sends a new link when asked, while the email is unconfirmed", async () => {
    await withClient(async (_ada, session) => {
      const grace = await session.signUp("Grace", { emailVerified: false });
      const sentBefore = mailsAbout(session, CONFIRM_SUBJECT).length;

      const response = await postAuth(session, "/send-verification-email", {
        email: grace.email,
      });

      expect(response.status).toBe(200);
      expect(mailsAbout(session, CONFIRM_SUBJECT)).toHaveLength(sentBefore + 1);
    });
  });
});

describe.skipIf(!hasTestDatabase)("account changes", () => {
  const withClient = useRollbackClient();

  async function userRow(session: TestSession, userId: string) {
    const [user] = await session.db.select().from(users).where(eq(users.id, userId));
    return { email: user?.email, emailVerified: user?.emailVerified, name: user?.name };
  }

  it("changes a confirmed email once the old address approves and the new one confirms", async () => {
    await withClient(async (ada, session) => {
      const cookie = await sessionCookie(session, ada.email);
      const newEmail = testEmail("ada-new");
      const approvedPage = `${CONFIRM_PAGE}?change=approved`;

      const asked = await postAuth(
        session,
        "/change-email",
        { newEmail, callbackURL: approvedPage },
        cookie,
      );
      expect(asked.status).toBe(200);
      const [approval, ...others] = mailsAbout(session, APPROVE_SUBJECT);
      expect(others).toEqual([]);
      expect(approval?.to).toBe(ada.email);
      expect(approval?.text).toContain(newEmail);

      expect((await openLink(session, approval)).href).toBe(`${approvedPage}&error=SIGN_IN_FIRST`);
      expect(mailsAbout(session, NEW_EMAIL_SUBJECT)).toEqual([]);
      expect((await openLink(session, approval, cookie)).href).toBe(approvedPage);
      expect(await userRow(session, ada.userId)).toMatchObject({ email: ada.email });

      const confirmation = mailsAbout(session, NEW_EMAIL_SUBJECT);
      expect(confirmation.map(({ to }) => to)).toEqual([newEmail]);
      expect((await openLink(session, confirmation[0])).href).toBe(
        `${CONFIRM_PAGE}?error=SIGN_IN_FIRST`,
      );
      expect(await userRow(session, ada.userId)).toMatchObject({ email: ada.email });
      expect((await openLink(session, confirmation[0], cookie)).href).toBe(CONFIRM_PAGE);
      expect(await userRow(session, ada.userId)).toMatchObject({
        email: newEmail,
        emailVerified: true,
      });
      await signIn(appOf(session), { email: newEmail, password: TEST_PASSWORD });
    });
  });

  it("replaces an unconfirmed email at once and asks to confirm the new one", async () => {
    await withClient(async (_ada, session) => {
      const grace = await session.signUp("Grace", { emailVerified: false });
      const cookie = await sessionCookie(session, grace.email);
      const newEmail = testEmail("grace-new");

      const asked = await postAuth(
        session,
        "/change-email",
        { newEmail, callbackURL: CONFIRM_PAGE },
        cookie,
      );
      expect(asked.status).toBe(200);
      expect(await userRow(session, grace.userId)).toMatchObject({
        email: newEmail,
        emailVerified: false,
      });

      const mail = mailsAbout(session, CONFIRM_SUBJECT).find(({ to }) => to === newEmail);
      expect((await openLink(session, mail, cookie)).href).toBe(CONFIRM_PAGE);
      expect(await userRow(session, grace.userId)).toMatchObject({ emailVerified: true });
    });
  });

  it("answers the same for an address another account has, and sends nothing", async () => {
    await withClient(async (ada, session) => {
      const grace = await session.signUp("Grace");
      const cookie = await sessionCookie(session, ada.email);

      const asked = await postAuth(session, "/change-email", { newEmail: grace.email }, cookie);

      expect(asked.status).toBe(200);
      expect(mailsAbout(session, APPROVE_SUBJECT)).toEqual([]);
      expect(await userRow(session, ada.userId)).toMatchObject({ email: ada.email });
    });
  });

  it("changes the password with the current one, signing out other sessions", async () => {
    await withClient(async (ada, session) => {
      const cookie = await sessionCookie(session, ada.email);
      const change = (currentPassword: string) =>
        postAuth(
          session,
          "/change-password",
          { currentPassword, newPassword: NEW_PASSWORD, revokeOtherSessions: true },
          cookie,
        );

      expect((await change("not the password")).status).toBe(400);
      expect((await ada.get("/workspaces")).status).toBe(200);

      expect((await change(TEST_PASSWORD)).status).toBe(200);
      expect((await ada.get("/workspaces")).status).toBe(401);
      await signIn(appOf(session), { email: ada.email, password: NEW_PASSWORD });
    });
  });

  it("renames the account", async () => {
    await withClient(async (ada, session) => {
      const cookie = await sessionCookie(session, ada.email);

      expect((await postAuth(session, "/update-user", { name: "Ada L." }, cookie)).status).toBe(
        200,
      );

      expect(await userRow(session, ada.userId)).toMatchObject({ name: "Ada L." });
    });
  });
});

describe.skipIf(!hasTestDatabase)("sign-in limits", () => {
  const withClient = useRollbackClient();

  /** An address no other test signs in from, as the limits' counts outlive each app. */
  function freshAddress(): string {
    const part = () => Math.floor(Math.random() * 254) + 1;
    return `10.${part()}.${part()}.${part()}`;
  }

  /** Signs in with a wrong password, over a connection from `peer`, as Node's server would. */
  function signInFrom(
    app: ReturnType<typeof createApp>,
    peer: string,
    forwardedFor?: string,
  ): Promise<Response> {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (forwardedFor !== undefined) {
      headers.set("X-Forwarded-For", forwardedFor);
    }
    const body = JSON.stringify({ email: testEmail("nobody"), password: "a wrong password" });
    return Promise.resolve(
      app.request(
        `${TEST_AUTH.publicUrl}${AUTH_PREFIX}/sign-in/email`,
        { method: "POST", headers, body },
        { incoming: { socket: { remoteAddress: peer } } },
      ),
    );
  }

  async function statuses(attempts: Promise<Response>[]): Promise<number[]> {
    return (await Promise.all(attempts)).map(({ status }) => status);
  }

  it("counts clients by their connection, whatever X-Forwarded-For they send", async () => {
    await withClient(async (_ada, session) => {
      const app = createApp({ db: session.db, auth: { ...TEST_AUTH, rateLimit: true } });
      const [client, other] = [freshAddress(), freshAddress()];

      for (let attempt = 0; attempt < 3; attempt++) {
        expect((await signInFrom(app, client)).status).toBe(401);
      }
      expect(
        await statuses([signInFrom(app, client), signInFrom(app, client, freshAddress())]),
      ).toEqual([429, 429]);
      expect((await signInFrom(app, other)).status).toBe(401);
    });
  });

  it("counts clients behind a proxy by the address it adds", async () => {
    await withClient(async (_ada, session) => {
      const app = createApp({
        db: session.db,
        auth: { ...TEST_AUTH, rateLimit: true },
        proxyHops: 1,
      });
      const [proxy, client, other] = [freshAddress(), freshAddress(), freshAddress()];

      for (let attempt = 0; attempt < 3; attempt++) {
        expect((await signInFrom(app, proxy, client)).status).toBe(401);
      }
      expect(await statuses([signInFrom(app, proxy, `${freshAddress()}, ${client}`)])).toEqual([
        429,
      ]);
      expect((await signInFrom(app, proxy, other)).status).toBe(401);
    });
  });
});
