import type { OpenAPIHono } from "@hono/zod-openapi";
import { createUnlockConditionShape } from "@kanbranch/core";
import { type Database, violatedConstraint } from "@kanbranch/db";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { AUTH_PREFIX, type AuthSettings, createAuth, SESSION_COOKIE } from "./auth";
import { type AppEnv, authenticate } from "./principal";
import { createRouter, ProblemError, problemResponse } from "./problem";
import { boardRoutes } from "./routes/boards";
import { cardRoutes } from "./routes/cards";
import { columnRoutes } from "./routes/columns";
import { dependencyRoutes } from "./routes/dependencies";
import { healthRoutes } from "./routes/health";
import { memberRoutes } from "./routes/members";
import { workspaceRoutes } from "./routes/workspaces";
import { UNLOCK_CONDITION_COMPONENT } from "./schemas";

export const API_PREFIX = "/api/v1";

const OPENAPI_PATH = `${API_PREFIX}/openapi.json`;

/** Far above any real board edit; stops oversized bodies before they are parsed. */
const MAX_BODY_BYTES = 1024 * 1024;

/**
 * Constraints that only fail when two requests race, since handlers check everything else
 * first. The client should reload and retry.
 */
const RACE_CONSTRAINTS: ReadonlySet<string> = new Set([
  "board_columns_position_unique",
  "cards_position_unique",
  "cards_column_fk",
]);

export interface AppOptions {
  readonly db: Database;
  readonly auth: AuthSettings;
  /** Log one line per request. Off in tests to keep their output readable. */
  readonly logRequests?: boolean;
}

/**
 * Builds the HTTP app without binding a port, so tests can call `app.request()` directly.
 *
 * Better Auth answers under `/api/auth`. Everything under `/api/v1` but the OpenAPI document
 * needs its session. Every error leaves as an RFC 9457 problem; unexpected ones are logged
 * and reported as a 500 without internal details.
 */
export function createApp({
  db,
  auth: authSettings,
  logRequests = false,
}: AppOptions): OpenAPIHono<AppEnv> {
  const app = createRouter();
  const auth = createAuth(db, authSettings);
  const requireSession = authenticate(auth);

  if (logRequests) {
    app.use(logger());
  }
  app.use(
    "/api/*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) =>
        problemResponse(c, 413, `Request bodies are limited to ${MAX_BODY_BYTES} bytes.`),
    }),
  );
  app.on(["GET", "POST"], `${AUTH_PREFIX}/*`, (c) => auth.handler(c.req.raw));
  app.use(`${API_PREFIX}/*`, (c, next) =>
    c.req.path === OPENAPI_PATH ? next() : requireSession(c, next),
  );

  app.route("/", healthRoutes({ db }));
  app.route(API_PREFIX, workspaceRoutes({ db }));
  app.route(API_PREFIX, memberRoutes({ db }));
  app.route(API_PREFIX, boardRoutes({ db }));
  app.route(API_PREFIX, columnRoutes({ db }));
  app.route(API_PREFIX, cardRoutes({ db }));
  app.route(API_PREFIX, dependencyRoutes({ db }));

  // Referenced by `unlockConditionField`; recursive, so it stays one small component.
  app.openAPIRegistry.register(UNLOCK_CONDITION_COMPONENT, createUnlockConditionShape());
  app.openAPIRegistry.registerComponent("securitySchemes", "session", {
    type: "apiKey",
    in: "cookie",
    name: SESSION_COOKIE,
    description: `Set by signing in through Better Auth, e.g. \`POST ${AUTH_PREFIX}/sign-in/email\`. Over HTTPS it is named \`__Secure-${SESSION_COOKIE}\`.`,
  });

  app.doc31(OPENAPI_PATH, {
    openapi: "3.1.0",
    info: {
      title: "KanBranch API",
      version: "0.0.0",
      description: [
        "Kanban boards whose cards unlock through dependency trees.",
        `Sign up and in through Better Auth under \`${AUTH_PREFIX}\`. Every route here then needs the session cookie and answers 401 without it.`,
        "Rows in workspaces you are not a member of answer 404, as if they did not exist.",
      ].join("\n\n"),
    },
    security: [{ session: [] }],
  });

  app.notFound((c) => problemResponse(c, 404, `No route for ${c.req.method} ${c.req.path}.`));
  app.onError((error, c) => {
    if (error instanceof ProblemError) {
      return problemResponse(c, error.status, error.message, error.options);
    }
    if (error instanceof HTTPException) {
      return problemResponse(c, error.status, error.message);
    }
    const constraint = violatedConstraint(error);
    if (constraint !== undefined && RACE_CONSTRAINTS.has(constraint)) {
      return problemResponse(
        c,
        409,
        "Another change touched the same data at the same moment. Reload and retry.",
      );
    }
    console.error(`Unhandled error on ${c.req.method} ${c.req.path}:`, error);
    return problemResponse(c, 500, "Unexpected server error.");
  });

  return app;
}
