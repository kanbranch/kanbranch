import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "@hono/zod-openapi";
import { GuardedArray, unlockConditionSchema } from "@kanbranch/core";
import { createDatabase, type DatabaseConnection } from "@kanbranch/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_PREFIX, createApp, MCP_PATH } from "./app";
import { AUTH_PREFIX } from "./auth";
import { readOpenApiFile, servedOpenApiDocument } from "./openapi-file";
import {
  addAgent,
  fakeLog,
  hasTestDatabase,
  seedBoard,
  TEST_AUTH,
  TEST_PASSWORD,
  useRollbackClient,
} from "./testing";

const databaseUrl = process.env.DATABASE_URL;

/** Nothing listens on port 1, so connections are refused right away. */
const UNREACHABLE_DATABASE_URL = "postgres://kanbranch:kanbranch@127.0.0.1:1/kanbranch";

describe("app without a reachable database", () => {
  let connection: DatabaseConnection;

  beforeAll(() => {
    connection = createDatabase(UNREACHABLE_DATABASE_URL);
  });

  afterAll(async () => {
    await connection.close();
  });

  it("reports the database as unreachable with a 503", async () => {
    const log = fakeLog();
    const response = await createApp({ db: connection.db, auth: TEST_AUTH, log }).request(
      "/health",
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", database: "unreachable" });
    expect(log.warn).toHaveBeenCalledOnce();
  });

  it("logs a line per request but health checks, and unexpected errors with the request's id", async () => {
    const log = fakeLog();
    const app = createApp({ db: connection.db, auth: TEST_AUTH, log, logRequests: true });
    const path = `${API_PREFIX}/workspaces`;

    const failed = await app.request(path, { headers: { Authorization: "Bearer kb_unknown" } });
    await app.request("/health");

    expect(failed.status).toBe(500);
    const requestId = failed.headers.get("X-Request-Id");
    expect(requestId).toEqual(expect.any(String));
    expect(log.error).toHaveBeenCalledExactlyOnceWith(`Unhandled error on GET ${path}`, {
      requestId,
      error: expect.any(Error),
    });
    expect(log.info).toHaveBeenCalledExactlyOnceWith(`GET ${path} 500`, {
      requestId,
      method: "GET",
      path,
      status: 500,
      durationMs: expect.any(Number),
    });
  });

  it("tells anyone where its source code is, where to ask for help, and how to sign in", async () => {
    const sourceUrl = "https://git.example.com/kanbranch";
    const supportEmail = "help@example.com";
    const unset = { sourceUrl: null, supportEmail: null, signInProviders: [], signUps: "open" };
    for (const [options, expected] of [
      [
        { sourceUrl, supportEmail },
        { ...unset, sourceUrl, supportEmail },
      ],
      [{}, unset],
      [
        {
          auth: {
            ...TEST_AUTH,
            oidc: {
              issuer: "http://127.0.0.1:9",
              clientId: "kanbranch",
              clientSecret: "secret",
              name: "Acme",
            },
          },
          log: fakeLog(),
        },
        { ...unset, signInProviders: [{ id: "oidc", name: "Acme" }] },
      ],
    ] as const) {
      const app = createApp({ db: connection.db, auth: TEST_AUTH, ...options });
      const response = await app.request(`${API_PREFIX}/about`);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(expected);
    }
  });

  it("serves an OpenAPI 3.1 document listing its routes", async () => {
    const response = await createApp({ db: connection.db, auth: TEST_AUTH }).request(
      `${API_PREFIX}/openapi.json`,
    );

    expect(response.status).toBe(200);
    const document = (await response.json()) as { paths: Record<string, unknown> };
    expect(document).toMatchObject({ openapi: "3.1.0", info: { title: "KanBranch API" } });
    expect(Object.keys(document.paths)).toContain("/health");
  });

  it("keeps the OpenAPI document small by documenting unlock rules as one recursive component", async () => {
    const response = await createApp({ db: connection.db, auth: TEST_AUTH }).request(
      `${API_PREFIX}/openapi.json`,
    );
    const text = await response.text();
    const document = JSON.parse(text) as { components: { schemas: Record<string, unknown> } };

    expect(Object.keys(document.components.schemas)).toContain("UnlockCondition");
    expect(text.length).toBeLessThan(150_000);
  });

  it("serves the web app beside the API, with security headers on both", async () => {
    const webRoot = mkdtempSync(join(tmpdir(), "kanbranch-web-"));
    try {
      writeFileSync(join(webRoot, "index.html"), "<title>KanBranch</title>");
      const app = createApp({ db: connection.db, auth: TEST_AUTH, webRoot });

      const page = await app.request("/boards/01900000-0000-7000-8000-000000000002");
      const api = await app.request(`${API_PREFIX}/nowhere`);
      expect(page.headers.get("Cache-Control")).toBe("no-cache");

      expect(await page.text()).toBe("<title>KanBranch</title>");
      expect(api.headers.get("Content-Type")).toBe("application/problem+json");
      for (const response of [page, api]) {
        expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
        expect(response.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
        expect(response.headers.has("Strict-Transport-Security")).toBe(false);
        expect(response.headers.get("Content-Security-Policy")).toBe(
          "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; " +
            "base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
        );
      }
    } finally {
      rmSync(webRoot, { recursive: true, force: true });
    }
  });

  it("serves the same document as the committed openapi.json (else run `pnpm generate:api`)", async () => {
    expect(await servedOpenApiDocument()).toEqual(await readOpenApiFile());
  });

  it("bounds every array a request may hold, by length or by stopping at a wrong item", async () => {
    const app = createApp({ db: connection.db, auth: TEST_AUTH });
    const unbounded: string[] = [];
    function visit(schema: unknown, path: string, seen: ReadonlySet<unknown>): void {
      if (!(schema instanceof z.core.$ZodType) || seen.has(schema)) {
        return;
      }
      const { def } = schema._zod;
      const isArray = def.type === "array";
      if (isArray && !(schema instanceof GuardedArray) && !hasMaxLength(schema)) {
        unbounded.push(path);
      }
      const inside = new Set([...seen, schema]);
      const parts = Object.entries(def.type === "object" ? { ...def, ...shapeOf(schema) } : def);
      for (const [name, part] of parts) {
        for (const each of Array.isArray(part) ? part : [part]) {
          visit(each, `${path}.${name}`, inside);
        }
      }
    }
    function hasMaxLength(schema: z.core.$ZodType): boolean {
      return (schema._zod.def.checks ?? []).some(({ _zod }) => _zod.def.check === "max_length");
    }
    function shapeOf(schema: z.core.$ZodType): object {
      return schema instanceof z.core.$ZodObject ? schema._zod.def.shape : {};
    }
    let bodies = 0;
    for (const definition of app.openAPIRegistry.definitions) {
      if (definition.type === "route") {
        const { method, path, request } = definition.route;
        const content = request?.body?.content["application/json"];
        const schema = content && "schema" in content ? content.schema : undefined;
        if (schema !== undefined) {
          bodies += 1;
          visit(schema, `${method} ${path}`, new Set());
        }
      }
    }
    visit(unlockConditionSchema, "unlock rule", new Set());

    expect(bodies).toBeGreaterThan(20);
    expect(unbounded).toEqual([]);
  });

  it("rejects bodies over the size limit with a 413 problem", async () => {
    const response = await createApp({ db: connection.db, auth: TEST_AUTH }).request(
      `${API_PREFIX}/workspaces`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "x".repeat(2 * 1024 * 1024) }),
      },
    );

    expect(response.status).toBe(413);
    expect(response.headers.get("Content-Type")).toBe("application/problem+json");
  });

  it("answers unknown routes with a 404 problem", async () => {
    const response = await createApp({ db: connection.db, auth: TEST_AUTH }).request("/nowhere", {
      method: "POST",
    });

    expect(response.status).toBe(404);
    expect(response.headers.get("Content-Type")).toBe("application/problem+json");
    expect(await response.json()).toEqual({
      type: "about:blank",
      title: "Not Found",
      status: 404,
      detail: "No route for POST /nowhere.",
    });
  });
});

describe.skipIf(databaseUrl === undefined)("app with the dev database", () => {
  let connection: DatabaseConnection;

  beforeAll(() => {
    connection = createDatabase(databaseUrl ?? "");
  });

  afterAll(async () => {
    await connection.close();
  });

  it("reports healthy", async () => {
    const response = await createApp({ db: connection.db, auth: TEST_AUTH }).request("/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "ok" });
  });
});

describe.skipIf(!hasTestDatabase)("caching", () => {
  const withClient = useRollbackClient();

  it("is refused for everything under /api: data, errors, streams, sign-ins and MCP", async () => {
    await withClient(async (ada, { fetch }) => {
      const { workspaceId, boardId } = await seedBoard(ada, "Launch");
      const { secret } = await addAgent(ada, workspaceId, "member");
      const authorization = { Authorization: `Bearer ${secret}` };
      const post = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...headers,
        },
        body: JSON.stringify(body),
      });
      const board = `${API_PREFIX}/boards/${boardId}`;
      const listTools = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };
      const requests: readonly [path: string, init: RequestInit, status: number][] = [
        [board, { headers: authorization }, 200],
        [`${board}/events`, { headers: authorization }, 200],
        [board, {}, 401],
        [`${API_PREFIX}/nowhere`, { headers: authorization }, 404],
        [`${AUTH_PREFIX}/sign-in/email`, post({ email: ada.email, password: TEST_PASSWORD }), 200],
        [`${AUTH_PREFIX}/get-session`, {}, 200],
        [MCP_PATH, post(listTools, authorization), 200],
      ];

      for (const [path, init, status] of requests) {
        const response = await fetch(new Request(`${TEST_AUTH.publicUrl}${path}`, init));
        expect([path, response.status]).toEqual([path, status]);
        expect(response.headers.get("Cache-Control")).toBe("no-store");
        await response.body?.cancel();
      }
    });
  });
});
