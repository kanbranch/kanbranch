import type { OpenAPIHono } from "@hono/zod-openapi";
import { createUnlockConditionShape } from "@kanbranch/core";
import { type Database, violatedConstraint } from "@kanbranch/db";
import { type Agent, createKanbranchHttpHandler } from "@kanbranch/mcp";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { bearerToken } from "./api-tokens";
import { AUTH_PREFIX, type AuthSettings, createAuth, SESSION_COOKIE } from "./auth";
import { BoardEvents } from "./board-events";
import { clientAddresses, peerAddress, withClientAddress } from "./client-address";
import { logMailer, type Mailer } from "./mail";
import { type AppEnv, authenticate, authenticateAgent, principalOf } from "./principal";
import { createRouter, ProblemError, problemResponse } from "./problem";
import { ABOUT_PATH, aboutRoutes } from "./routes/about";
import { agentRoutes } from "./routes/agents";
import { boardEventRoutes, DEFAULT_STREAM_LIMITS, type StreamLimits } from "./routes/board-events";
import { boardRoutes } from "./routes/boards";
import { cardRoutes } from "./routes/cards";
import { columnRoutes } from "./routes/columns";
import { dependencyRoutes } from "./routes/dependencies";
import { healthRoutes } from "./routes/health";
import { memberRoutes } from "./routes/members";
import { scaleRoutes } from "./routes/scales";
import { tagRoutes } from "./routes/tags";
import { workspaceRoutes } from "./routes/workspaces";
import { UNLOCK_CONDITION_COMPONENT } from "./schemas";
import { webApp } from "./web-app";

export const API_PREFIX = "/api/v1";

/** Where agents reach the MCP server over Streamable HTTP, with their API token. */
export const MCP_PATH = "/api/mcp";

const OPENAPI_PATH = `${API_PREFIX}/openapi.json`;

/** The paths under `API_PREFIX` that answer without a session or a token. */
const PUBLIC_PATHS: ReadonlySet<string> = new Set([OPENAPI_PATH, `${API_PREFIX}${ABOUT_PATH}`]);

/** Far above any real board edit; stops oversized bodies before they are parsed. */
const MAX_BODY_BYTES = 1024 * 1024;

/**
 * Pages may only load the server's own scripts, styles, fonts and images, and only talk to it,
 * so injected markup can't pull code from elsewhere or send data out. Styles may also be inline:
 * React Flow, sonner and dnd-kit set them from scripts.
 */
const CONTENT_SECURITY_POLICY = {
  defaultSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'"],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'self'"],
};

/**
 * Constraints that only fail when two requests race, since handlers check everything else
 * first. The client should reload and retry.
 */
const RACE_CONSTRAINTS: ReadonlySet<string> = new Set([
  "board_columns_position_unique",
  "cards_position_unique",
  "cards_column_fk",
  "cards_priority_fk",
  "cards_complexity_fk",
  "scale_levels_position_unique",
  "scale_levels_name_unique",
  "tags_name_unique",
  "card_tags_card_fk",
  "card_tags_tag_fk",
]);

export interface AppOptions {
  readonly db: Database;
  readonly auth: AuthSettings;
  /**
   * Board changes for event streams to pass on. The server feeds them from Postgres; without
   * them, streams only send heartbeats.
   */
  readonly events?: BoardEvents;
  /** Defaults to `DEFAULT_STREAM_LIMITS`. */
  readonly streamLimits?: StreamLimits;
  /** The web app's build to serve beside the API, as the production image does. */
  readonly webRoot?: string | undefined;
  /** Where this server's source code is. Without it, the app links to none. */
  readonly sourceUrl?: string | undefined;
  /** Sends account emails, such as password reset links. Defaults to `logMailer`. */
  readonly mailer?: Mailer;
  /** Log one line per request. Off in tests to keep their output readable. */
  readonly logRequests?: boolean;
  /** Aborted when the server shuts down: open MCP streams end then, so it can close. */
  readonly signal?: AbortSignal;
  /**
   * How many proxies requests pass through, each adding to `X-Forwarded-For`, so Better Auth
   * limits sign-ins per client address (`clientAddresses`). Defaults to 0: clients connect
   * directly.
   */
  readonly proxyHops?: number;
}

/**
 * Builds the HTTP app without binding a port, so tests can call `app.request()` directly.
 *
 * Better Auth answers under `/api/auth`. Everything under `/api/v1` but `PUBLIC_PATHS` needs its
 * session, or an agent's API token. Agents also reach the MCP server at `/api/mcp` with their
 * token; its tools call the API in-process with it. Every error leaves as an RFC 9457 problem;
 * unexpected ones are logged and reported as a 500 without internal details.
 */
export function createApp({
  db,
  auth: authSettings,
  events = new BoardEvents(),
  streamLimits = DEFAULT_STREAM_LIMITS,
  webRoot,
  sourceUrl,
  mailer = logMailer,
  logRequests = false,
  signal,
  proxyHops = 0,
}: AppOptions): OpenAPIHono<AppEnv> {
  const app = createRouter();
  const auth = createAuth(db, authSettings, mailer);
  const requirePrincipal = authenticate({ auth, db });

  if (logRequests) {
    const logRequest = logger();
    // Container health checks would fill the log.
    app.use((c, next) => (c.req.path === "/health" ? next() : logRequest(c, next)));
  }
  // HSTS is left to the TLS proxy in front, which knows whether the site is all HTTPS.
  app.use(
    secureHeaders({
      strictTransportSecurity: false,
      contentSecurityPolicy: CONTENT_SECURITY_POLICY,
    }),
  );
  app.use(
    "/api/*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) =>
        problemResponse(c, 413, `Request bodies are limited to ${MAX_BODY_BYTES} bytes.`),
    }),
  );
  const clientAddressOf = clientAddresses(proxyHops);
  app.on(["GET", "POST"], `${AUTH_PREFIX}/*`, (c) => {
    const address = clientAddressOf(c.req.header("X-Forwarded-For"), peerAddress(c));
    return auth.handler(withClientAddress(c.req.raw, address));
  });
  app.use(`${API_PREFIX}/*`, (c, next) =>
    PUBLIC_PATHS.has(c.req.path) ? next() : requirePrincipal(c, next),
  );

  const mcp = createKanbranchHttpHandler(
    async (request) => app.request(request),
    (error) => console.error("MCP error:", error),
  );
  signal?.addEventListener(
    "abort",
    () => {
      mcp.close().catch((error: unknown) => console.error("MCP did not close cleanly:", error));
    },
    { once: true },
  );
  app.all(MCP_PATH, authenticateAgent({ db }), (c) => mcp.fetch(c.req.raw, mcpAgent(c)));

  app.route("/", healthRoutes({ db }));
  app.route(API_PREFIX, aboutRoutes({ sourceUrl }));
  app.route(API_PREFIX, workspaceRoutes({ db }));
  app.route(API_PREFIX, memberRoutes({ db }));
  app.route(API_PREFIX, agentRoutes({ db }));
  app.route(API_PREFIX, boardRoutes({ db }));
  app.route(API_PREFIX, boardEventRoutes({ db, events, limits: streamLimits }));
  app.route(API_PREFIX, columnRoutes({ db }));
  app.route(API_PREFIX, cardRoutes({ db }));
  app.route(API_PREFIX, dependencyRoutes({ db }));
  app.route(API_PREFIX, scaleRoutes({ db }));
  app.route(API_PREFIX, tagRoutes({ db }));

  // Referenced by `unlockConditionField`; recursive, so it stays one small component.
  app.openAPIRegistry.register(UNLOCK_CONDITION_COMPONENT, createUnlockConditionShape());
  app.openAPIRegistry.registerComponent("securitySchemes", "session", {
    type: "apiKey",
    in: "cookie",
    name: SESSION_COOKIE,
    description: `Set by signing in through Better Auth, e.g. \`POST ${AUTH_PREFIX}/sign-in/email\`. Over HTTPS it is named \`__Secure-${SESSION_COOKIE}\`.`,
  });
  app.openAPIRegistry.registerComponent("securitySchemes", "token", {
    type: "http",
    scheme: "bearer",
    description:
      "An agent's API token, from creating an agent or issuing it a token. A request with an `Authorization` header is judged by it alone, never by cookies.",
  });

  app.doc31(OPENAPI_PATH, {
    openapi: "3.1.0",
    info: {
      title: "KanBranch API",
      version: "0.0.0",
      description: [
        "Kanban boards whose cards unlock through dependency trees.",
        `People sign up and in through Better Auth under \`${AUTH_PREFIX}\` and send its session cookie. Agents send an API token as \`Authorization: Bearer <token>\`. Every route that needs one or the other answers 401 without it.`,
        "Rows in workspaces you are not a member of answer 404, as if they did not exist.",
      ].join("\n\n"),
    },
    security: [{ session: [] }, { token: [] }],
  });

  if (webRoot !== undefined) {
    app.use(webApp(webRoot));
  }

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

/** The agent `authenticateAgent` let through to the MCP endpoint, with the token it sent. */
function mcpAgent(c: Context<AppEnv>): Agent {
  const token = bearerToken(c.req.header("Authorization") ?? "");
  if (token === undefined) {
    throw new Error(`${MCP_PATH} ran without authenticateAgent().`);
  }
  return { agentId: principalOf(c).userId, token };
}
