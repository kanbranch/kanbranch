import { users, verifications } from "@kanbranch/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { AUTH_PREFIX } from "./auth";
import { type RequestHandler, SignInError, signIn } from "./in-process-client";
import {
  addAgent,
  hasTestDatabase,
  type Ids,
  TEST_AUTH,
  TEST_PASSWORD,
  type TestSession,
  useRollbackClient,
} from "./testing";

const RESET_PAGE = `${TEST_AUTH.publicUrl}/reset-password`;
const NEW_PASSWORD = "a new password, long enough";

/** The app behind a test session, for the clients that sign in. */
function appOf({ fetch }: TestSession): RequestHandler {
  return { request: (path, init) => fetch(new Request(`${TEST_AUTH.publicUrl}${path}`, init)) };
}

async function postAuth(session: TestSession, path: string, body: unknown): Promise<Response> {
  return session.fetch(
    new Request(`${TEST_AUTH.publicUrl}${AUTH_PREFIX}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

async function requestReset(session: TestSession, email: string): Promise<Response> {
  return postAuth(session, "/request-password-reset", { email, redirectTo: RESET_PAGE });
}

/** Opens the emailed link, as a browser would, and returns the token it hands the web app. */
async function tokenFromLink(session: TestSession, text: string): Promise<string> {
  const link = text.match(/https?:\/\/\S+\/reset-password\/\S+/)?.[0];
  expect(link).toBeDefined();
  const response = await session.fetch(new Request(link ?? "", { redirect: "manual" }));
  expect(response.status).toBe(302);
  const target = new URL(response.headers.get("Location") ?? "");
  expect(`${target.origin}${target.pathname}`).toBe(RESET_PAGE);
  return target.searchParams.get("token") ?? "";
}

describe.skipIf(!hasTestDatabase)("password reset", () => {
  const withClient = useRollbackClient();

  it("emails a link that sets a new password and signs the account out everywhere", async () => {
    await withClient(async (ada, session) => {
      expect((await requestReset(session, ada.email)).status).toBe(200);

      expect(session.mails).toHaveLength(1);
      const [mail] = session.mails;
      expect(mail?.to).toBe(ada.email);
      expect(mail?.subject).toBe("Reset your KanBranch password");
      const token = await tokenFromLink(session, mail?.text ?? "");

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
      const token = await tokenFromLink(session, session.mails[0]?.text ?? "");
      await postAuth(session, "/reset-password", { token, newPassword: NEW_PASSWORD });

      const again = await postAuth(session, "/reset-password", {
        token,
        newPassword: "yet another password",
      });
      expect(again.status).toBe(400);
    });
  });

  it("answers the same for an email without an account, and sends nothing", async () => {
    await withClient(async (_ada, session) => {
      const response = await requestReset(session, "nobody@example.com");

      expect(response.status).toBe(200);
      expect(session.mails).toEqual([]);
    });
  });

  it("gives agents no link, so they never get a password", async () => {
    await withClient(async (ada, session) => {
      const workspace = await ada.post<Ids>("/workspaces", { name: "Acme" });
      const { agentId } = await addAgent(ada, workspace.body.id, "member");
      const [agent] = await session.db.select().from(users).where(eq(users.id, agentId));

      const response = await requestReset(session, agent?.email ?? "");

      expect(response.status).toBe(200);
      expect(session.mails).toEqual([]);
      const tokens = await session.db
        .select()
        .from(verifications)
        .where(eq(verifications.value, agentId));
      expect(tokens).toEqual([]);
    });
  });
});
