import { describe, expect, it } from "vitest";
import { API_PREFIX, createApp } from "./app";
import { AUTH_PREFIX, SESSION_COOKIE } from "./auth";
import { inProcessClient, SignInError, signIn, signUp } from "./in-process-client";
import { hasTestDatabase, TEST_AUTH, useRollbackClient } from "./testing";

describe.skipIf(!hasTestDatabase)("authentication", () => {
  const withClient = useRollbackClient();

  it("serves the OpenAPI document without a session", async () => {
    await withClient(async (_client, { db }) => {
      const app = createApp({ db, auth: TEST_AUTH });
      const response = await app.request(`${API_PREFIX}/openapi.json`);
      expect(response.status).toBe(200);
    });
  });

  it("answers 401 with a problem without a session, or with a forged one", async () => {
    await withClient(async (_client, { db, anonymous }) => {
      const missing = await anonymous.get("/workspaces");
      expect(missing).toEqual({
        status: 401,
        body: {
          type: "about:blank",
          title: "Unauthorized",
          status: 401,
          detail: "Sign in to use the API.",
        },
      });

      const forged = inProcessClient(
        createApp({ db, auth: TEST_AUTH }),
        `${SESSION_COOKIE}=made-up.signature`,
      );
      expect((await forged.get("/workspaces")).status).toBe(401);
    });
  });

  it("signs a user in again with their password, and refuses a wrong one", async () => {
    await withClient(async (ada, { db }) => {
      const app = createApp({ db, auth: TEST_AUTH });
      await ada.post("/workspaces", { name: "Acme" });

      const again = await signIn(app, {
        email: "ada@example.com",
        password: "correct horse battery staple",
      });
      expect(again.userId).toBe(ada.userId);
      expect((await again.get("/workspaces")).body).toMatchObject({ items: [{ name: "Acme" }] });

      const wrong = signIn(app, { email: "ada@example.com", password: "wrong password" });
      await expect(wrong).rejects.toMatchObject({ name: "SignInError", status: 401 });
      await expect(wrong).rejects.toBeInstanceOf(SignInError);
    });
  });

  it("refuses a second account with the same email", async () => {
    await withClient(async (_ada, { db }) => {
      const app = createApp({ db, auth: TEST_AUTH });
      const twin = signUp(app, {
        name: "Ada again",
        email: "ADA@example.com",
        password: "another long password",
      });
      await expect(twin).rejects.toBeInstanceOf(SignInError);
    });
  });

  it("ends the session on sign-out", async () => {
    await withClient(async (_ada, { db }) => {
      const app = createApp({ db, auth: TEST_AUTH });
      const signUpResponse = await app.request(`${AUTH_PREFIX}/sign-up/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Bo", email: "bo@example.com", password: "a long password" }),
      });
      const cookie = signUpResponse.headers
        .getSetCookie()
        .map((value) => value.split(";", 1)[0])
        .join("; ");
      const bo = inProcessClient(app, cookie);
      expect((await bo.get("/workspaces")).status).toBe(200);

      const signOut = await app.request(`${AUTH_PREFIX}/sign-out`, {
        method: "POST",
        headers: { Cookie: cookie, Origin: TEST_AUTH.publicUrl },
      });
      expect(signOut.status).toBe(200);
      expect((await bo.get("/workspaces")).status).toBe(401);
    });
  });
});
