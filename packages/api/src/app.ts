import type { OpenAPIHono } from "@hono/zod-openapi";
import { createUnlockConditionShape, KANBRANCH_VERSION } from "@kanbranch/core";
import { type Database, violatedConstraint } from "@kanbranch/db";
import { type Agent, createKanbranchHttpHandler } from "@kanbranch/mcp";
import type { Context, Next } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { bearerToken } from "./api-tokens";
import { AUTH_PREFIX, type AuthSettings, createAuth, SESSION_COOKIE } from "./auth";
import { clientAddresses, peerAddress, withClientAddress } from "./client-address";
import { DEFAULT_LIMITS, type Limits, limitRequests } from "./limits";
import { LiveEvents } from "./live-events";
import { type Logger, stdoutLogger } from "./log";
import { logMailer, type Mailer } from "./mail";
import { type AppEnv, authenticate, authenticateAgent, principalOf } from "./principal";
import { createRouter, ProblemError, problemResponse } from "./problem";
import { loggedPath, requestLog } from "./request-log";
import { ABOUT_PATH, aboutRoutes } from "./routes/about";
import { agentRoutes } from "./routes/agents";
import { boardRoutes } from "./routes/boards";
import { cardRoutes } from "./routes/cards";
import { columnRoutes } from "./routes/columns";
import { dependencyRoutes } from "./routes/dependencies";
import { DEFAULT_STREAM_LIMITS, eventRoutes, type StreamLimits } from "./routes/events";
import { healthRoutes } from "./routes/health";
import { historyRoutes } from "./routes/history";
import { invitationRoutes } from "./routes/invitations";
import { memberRoutes } from "./routes/members";
import { preferenceRoutes } from "./routes/preferences";
import { savedTreeRoutes } from "./routes/saved-trees";
import { scaleRoutes } from "./routes/scales";
import { tagRoutes } from "./routes/tags";
import { IMPORT_PATH, importGuard, workspaceRoutes } from "./routes/workspaces";
import { UNLOCK_CONDITION_COMPONENT } from "./schemas";
import { webApp } from "./web-app";

export const API_PREFIX = "/api/v1";

/** Where agents reach the MCP server over Streamable HTTP, with their API token. */
export const MCP_PATH = "/api/mcp";

const OPENAPI_PATH = `${API_PREFIX}/openapi.json`;

/** The paths under `API_PREFIX` that answer without a session or a token. */
const PUBLIC_PATHS: ReadonlySet<string> = new Set([OPENAPI_PATH, `${API_PREFIX}${ABOUT_PATH}`]);

/** Container health checks, which would fill the log. */
const UNLOGGED_PATHS: ReadonlySet<string> = new Set(["/health"]);

/** Far above any real board edit; stops oversized bodies before they are parsed. */
const MAX_BODY_BYTES = 1024 * 1024;
/** For importing workspaces: around twenty thousand cards. */
const MAX_IMPORT_BYTES = 20 * MAX_BODY_BYTES;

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
  "cards_column_fk",
  "cards_priority_fk",
  "cards_complexity_fk",
  "scale_levels_position_unique",
  "scale_levels_name_unique",
  "tags_name_unique",
  "saved_trees_name_unique",
  "card_tags_card_fk",
  "card_places_card_fk",
  "card_tags_tag_fk",
]);

export interface AppOptions {
  readonly db: Database;
  readonly auth: AuthSettings;
  /** Where the server logs to. Defaults to standard output, in JSON lines (`stdoutLogger`). */
  readonly log?: Logger;
  /**
   * Changes for event streams to pass on. The server feeds them from Postgres; without them,
   * streams only send heartbeats.
   */
  readonly events?: LiveEvents;
  /** Defaults to `DEFAULT_STREAM_LIMITS`. */
  readonly streamLimits?: StreamLimits;
  /** What accounts may make and ask of the server. Defaults to `DEFAULT_LIMITS`. */
  readonly limits?: Limits;
  /** The web app's build to serve beside the API, as the production image does. */
  readonly webRoot?: string | undefined;
  /** Where this server's source code is. Without it, the app links to none. */
  readonly sourceUrl?: string | undefined;
  /** Where people write to for help with this server. Without it, the app shows none. */
  readonly supportEmail?: string | undefined;
  /** Sends emails, such as password reset links and invitations. Defaults to `logMailer` on `log`. */
  readonly mailer?: Mailer;
  /** Log one line per request but health checks. Off in tests to keep their output readable. */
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
 * unexpected ones are logged and reported as a 500 without internal details. Every response
 * carries its request's id in `X-Request-Id`, which its log lines share, and none under `/api`
 * may be cached.
 */
export function createApp({
  db,
  auth: authSettings,
  log = stdoutLogger,
  events = new LiveEvents(log),
  streamLimits = DEFAULT_STREAM_LIMITS,
  limits = DEFAULT_LIMITS,
  webRoot,
  sourceUrl,
  supportEmail,
  mailer = logMailer(log),
  logRequests = false,
  signal,
  proxyHops = 0,
}: AppOptions): OpenAPIHono<AppEnv> {
  const app = createRouter();
  const auth = createAuth(db, authSettings, mailer, log);
  const limitRequestsPerAccount = limitRequests(limits.requestsPerMinute);
  const requirePrincipal = authenticate({ auth, db });

  app.use(requestId());
  if (logRequests) {
    app.use(requestLog(log, UNLOGGED_PATHS));
  }
  // HSTS is left to the TLS proxy in front, which knows whether the site is all HTTPS.
  app.use(
    secureHeaders({
      strictTransportSecurity: false,
      contentSecurityPolicy: CONTENT_SECURITY_POLICY,
    }),
  );
  app.use("/api/*", withoutCaching);
  const usualLimit = bodiesUpTo(MAX_BODY_BYTES);
  app.use("/api/*", (c, next) =>
    c.req.path === `${API_PREFIX}${IMPORT_PATH}` ? next() : usualLimit(c, next),
  );
  const clientAddressOf = clientAddresses(proxyHops, (message) => log.warn(message));
  app.on(["GET", "POST"], `${AUTH_PREFIX}/*`, (c) => {
    const address = clientAddressOf(c.req.header("X-Forwarded-For"), peerAddress(c));
    return auth.handler(withClientAddress(c.req.raw, address));
  });
  for (const guard of [requirePrincipal, limitRequestsPerAccount]) {
    app.use(`${API_PREFIX}/*`, (c, next) =>
      PUBLIC_PATHS.has(c.req.path) ? next() : guard(c, next),
    );
  }
  // Only once they may import, as reading so much from anyone would be too generous.
  app.use(`${API_PREFIX}${IMPORT_PATH}`, importGuard({ db, limits }), bodiesUpTo(MAX_IMPORT_BYTES));

  const mcp = createKanbranchHttpHandler(
    async (request) => app.request(request),
    (error) => log.error("MCP error", { error }),
  );
  signal?.addEventListener(
    "abort",
    () => {
      mcp.close().catch((error: unknown) => log.error("MCP did not close cleanly", { error }));
    },
    { once: true },
  );
  app.all(MCP_PATH, authenticateAgent({ db }), limitRequestsPerAccount, (c) =>
    mcp.fetch(c.req.raw, mcpAgent(c)),
  );

  app.route("/", healthRoutes({ db, log }));
  app.route(API_PREFIX, aboutRoutes({ db, sourceUrl, supportEmail, auth: authSettings }));
  app.route(API_PREFIX, workspaceRoutes({ db, limits }));
  app.route(API_PREFIX, memberRoutes({ db, log, mailer, auth: authSettings }));
  app.route(API_PREFIX, invitationRoutes({ db }));
  app.route(API_PREFIX, agentRoutes({ db, limits }));
  app.route(API_PREFIX, boardRoutes({ db, limits }));
  app.route(API_PREFIX, eventRoutes({ db, events, limits: streamLimits }));
  app.route(API_PREFIX, columnRoutes({ db, limits }));
  app.route(API_PREFIX, cardRoutes({ db, limits }));
  app.route(API_PREFIX, dependencyRoutes({ db }));
  app.route(API_PREFIX, historyRoutes({ db }));
  app.route(API_PREFIX, scaleRoutes({ db, limits }));
  app.route(API_PREFIX, tagRoutes({ db, limits }));
  app.route(API_PREFIX, preferenceRoutes({ db }));
  app.route(API_PREFIX, savedTreeRoutes({ db }));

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
      version: KANBRANCH_VERSION,
      description: [
        "Kanban boards whose cards unlock through dependency trees.",
        `People sign up and in through Better Auth under \`${AUTH_PREFIX}\` and send its session cookie. Agents send an API token as \`Authorization: Bearer <token>\`. Every route that needs one or the other answers 401 without it.`,
        `Each person and agent may make ${limits.requestsPerMinute} requests a minute; more answer 429.`,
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
    log.error(`Unhandled error on ${c.req.method} ${loggedPath(c.req.path)}`, {
      requestId: c.get("requestId"),
      error,
    });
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

/**
 * Middleware that tells browsers, proxies and CDNs to keep no copy of the answer, errors and
 * event streams included, as it may be one person's alone.
 */
async function withoutCaching(c: Context<AppEnv>, next: Next): Promise<void> {
  await next();
  c.header("Cache-Control", "no-store");
}

/** Middleware that answers 413 to requests with a body over `maxSize` bytes. */
function bodiesUpTo(maxSize: number) {
  return bodyLimit({
    maxSize,
    onError: (c) =>
      problemResponse(c, 413, `This request's body is limited to ${maxSize / 1024 / 1024} MB.`),
  });
}
