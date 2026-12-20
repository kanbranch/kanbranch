import type { Database } from "@kanbranch/db";
import type { Context, MiddlewareHandler } from "hono";
import type { RequestIdVariables } from "hono/request-id";
import { bearerToken, hashApiToken } from "./api-tokens";
import type { Auth } from "./auth";
import { ProblemError } from "./problem";
import { findApiTokenByHash, touchApiToken } from "./store/api-tokens";

/** People sign in for a session; agents send an API token. */
export type PrincipalKind = "person" | "agent";

/** Who a request acts for. Every row a handler touches must be in one of their workspaces. */
export interface Principal {
  readonly userId: string;
  readonly kind: PrincipalKind;
}

/**
 * Hono environment of every router: `authenticate` sets the principal under `/api/v1`, and the
 * app gives every request an id, which its log lines share.
 */
export interface AppEnv {
  Variables: { principal: Principal | undefined } & RequestIdVariables;
}

/**
 * The principal `authenticate` found for this request.
 *
 * @throws Error when the route was mounted without `authenticate`, a programming error.
 */
export function principalOf(c: {
  var: { principal: Principal | undefined };
  req: { method: string; path: string };
}): Principal {
  const { principal } = c.var;
  if (principal === undefined) {
    throw new Error(`${c.req.method} ${c.req.path} ran without authenticate().`);
  }
  return principal;
}

/**
 * Answers 401 unless the request carries a valid API token or session, and sets the principal
 * otherwise. A request with an `Authorization` header is judged by it alone, never by cookies.
 */
export function authenticate({
  auth,
  db,
}: {
  auth: Auth;
  db: Database;
}): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const authorization = c.req.header("Authorization");
    const principal =
      authorization === undefined ? await personOf(c, auth) : await agentOf(db, authorization);
    c.set("principal", principal);
    await next();
  };
}

/**
 * Answers 401 unless the request carries a valid API token, and sets the principal, always an
 * agent. For endpoints only agents use, such as MCP, where session cookies don't count.
 */
export function authenticateAgent({ db }: { db: Database }): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const authorization = c.req.header("Authorization");
    if (authorization === undefined) {
      throw new ProblemError(401, "Send an agent's API token as `Authorization: Bearer <token>`.");
    }
    c.set("principal", await agentOf(db, authorization));
    await next();
  };
}

/**
 * The person whose session cookie the request carries. Sessions slide: when Better Auth
 * extends one, its refreshed cookie rides on the response.
 */
async function personOf(c: Context<AppEnv>, auth: Auth): Promise<Principal> {
  const { headers, response: session } = await auth.api.getSession({
    headers: c.req.raw.headers,
    returnHeaders: true,
  });
  if (session === null) {
    throw new ProblemError(401, "Sign in, or send an API token, to use the API.");
  }
  for (const cookie of headers.getSetCookie()) {
    c.header("Set-Cookie", cookie, { append: true });
  }
  return { userId: session.user.id, kind: "person" };
}

/** The agent whose token the `Authorization` header carries. */
async function agentOf(db: Database, authorization: string): Promise<Principal> {
  const secret = bearerToken(authorization);
  if (secret === undefined) {
    throw new ProblemError(401, "Send API tokens as `Authorization: Bearer <token>`.");
  }
  const token = await findApiTokenByHash(db, hashApiToken(secret));
  if (token === undefined) {
    throw new ProblemError(401, "The API token is invalid or was revoked.");
  }
  if (token.expiresAt !== null && token.expiresAt.getTime() <= Date.now()) {
    throw new ProblemError(
      401,
      `The API token expired at ${token.expiresAt.toISOString()}. Ask an owner or admin of its workspace for a new one.`,
    );
  }
  await touchApiToken(db, token.id);
  return { userId: token.agentId, kind: "agent" };
}
