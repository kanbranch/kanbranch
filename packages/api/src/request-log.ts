import type { MiddlewareHandler } from "hono";
import { AUTH_PREFIX } from "./auth";
import type { Logger } from "./log";
import type { AppEnv } from "./principal";

/** Password reset links carry their token in the path, which logs must not keep. */
const SECRET_SEGMENT = new RegExp(`^(${AUTH_PREFIX}/reset-password/)[^/]+$`);

/**
 * Logs one line per request once its response starts: method, path, status, how long the
 * server took to start answering, and the request's id, which an error it hit logs too. Event
 * streams start answering at once and go on, so their time is until they opened.
 *
 * @param skip Paths not to log, such as container health checks, which would fill the log.
 */
export function requestLog(log: Logger, skip: ReadonlySet<string>): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (skip.has(c.req.path)) {
      return next();
    }
    const start = performance.now();
    await next();
    const path = loggedPath(c.req.path);
    log.info(`${c.req.method} ${path} ${c.res.status}`, {
      requestId: c.get("requestId"),
      method: c.req.method,
      path,
      status: c.res.status,
      durationMs: Math.round(performance.now() - start),
    });
  };
}

/** A request's path as logs show it, without secrets it may hold. */
export function loggedPath(path: string): string {
  return path.replace(SECRET_SEGMENT, "$1:token");
}
