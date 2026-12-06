import type { MiddlewareHandler } from "hono";
import type { Auth } from "./auth";
import { ProblemError } from "./problem";

/** Who a request acts for. Every row a handler touches must be in one of their workspaces. */
export interface Principal {
  readonly userId: string;
}

/** Hono environment of every router: `authenticate` sets the principal under `/api/v1`. */
export interface AppEnv {
  Variables: { principal: Principal | undefined };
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
 * Answers 401 unless the request carries a valid session, and sets the principal otherwise.
 *
 * Sessions slide: when Better Auth extends one, its refreshed cookie rides on the response.
 */
export function authenticate(auth: Auth): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const { headers, response: session } = await auth.api.getSession({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    if (session === null) {
      throw new ProblemError(401, "Sign in to use the API.");
    }
    for (const cookie of headers.getSetCookie()) {
      c.header("Set-Cookie", cookie, { append: true });
    }
    c.set("principal", { userId: session.user.id });
    await next();
  };
}
