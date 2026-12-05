import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { createRouter, problemResponse } from "./problem";
import { healthRoutes } from "./routes/health";

export const API_PREFIX = "/api/v1";

export interface AppOptions {
  readonly db: Database;
  /** Log one line per request. Off in tests to keep their output readable. */
  readonly logRequests?: boolean;
}

/**
 * Builds the HTTP app without binding a port, so tests can call `app.request()` directly.
 *
 * Every error leaves as an RFC 9457 problem; unexpected ones are logged and reported as a 500
 * without internal details.
 */
export function createApp({ db, logRequests = false }: AppOptions): OpenAPIHono {
  const app = createRouter();
  if (logRequests) {
    app.use(logger());
  }

  app.route("/", healthRoutes({ db }));

  app.doc31(`${API_PREFIX}/openapi.json`, {
    openapi: "3.1.0",
    info: {
      title: "KanBranch API",
      version: "0.0.0",
      description: "Kanban boards whose cards unlock through dependency trees.",
    },
  });

  app.notFound((c) => problemResponse(c, 404, `No route for ${c.req.method} ${c.req.path}.`));
  app.onError((error, c) => {
    if (error instanceof HTTPException) {
      return problemResponse(c, error.status, error.message);
    }
    console.error(`Unhandled error on ${c.req.method} ${c.req.path}:`, error);
    return problemResponse(c, 500, "Unexpected server error.");
  });

  return app;
}
