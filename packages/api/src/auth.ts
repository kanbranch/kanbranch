import { accounts, type Database, sessions, users, verifications } from "@kanbranch/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

/** Where Better Auth's endpoints live: sign-up, sign-in, sign-out, sessions. */
export const AUTH_PREFIX = "/api/auth";

const COOKIE_PREFIX = "kanbranch";

/** Name of the session cookie; Better Auth prepends `__Secure-` over HTTPS. */
export const SESSION_COOKIE = `${COOKIE_PREFIX}.session_token`;

export interface AuthSettings {
  /** Signs session cookies. At least 32 random characters; changing it signs everyone out. */
  readonly secret: string;
  /**
   * The URL people open the app at. Better Auth trusts requests from its origin and builds
   * links with it. Behind a proxy in development, that is the web dev server.
   */
  readonly publicUrl: string;
}

/**
 * Better Auth on our database: users sign up and in with an email and a password, and get
 * a session cookie that `/api/v1` accepts.
 *
 * Ids come from Postgres (`uuidv7()`), like every other row.
 */
export function createAuth(db: Database, { secret, publicUrl }: AuthSettings) {
  return betterAuth({
    appName: "KanBranch",
    baseURL: publicUrl,
    basePath: AUTH_PREFIX,
    secret,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
    }),
    emailAndPassword: { enabled: true },
    advanced: {
      cookiePrefix: COOKIE_PREFIX,
      database: { generateId: "uuid" },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
