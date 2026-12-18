import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase, type DatabaseConnection } from "@kanbranch/db";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API_PREFIX, createApp } from "./app";
import { readOpenApiFile, servedOpenApiDocument } from "./openapi-file";
import { TEST_AUTH } from "./testing";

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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reports the database as unreachable with a 503", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = await createApp({ db: connection.db, auth: TEST_AUTH }).request("/health");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", database: "unreachable" });
    expect(warn).toHaveBeenCalledOnce();
  });

  it("tells anyone where its source code is, when it knows", async () => {
    const sourceUrl = "https://git.example.com/kanbranch";
    for (const [options, expected] of [
      [{ sourceUrl }, { sourceUrl }],
      [{}, { sourceUrl: null }],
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
    expect(text.length).toBeLessThan(100_000);
  });

  it("serves the web app beside the API, with security headers on both", async () => {
    const webRoot = mkdtempSync(join(tmpdir(), "kanbranch-web-"));
    try {
      writeFileSync(join(webRoot, "index.html"), "<title>KanBranch</title>");
      const app = createApp({ db: connection.db, auth: TEST_AUTH, webRoot });

      const page = await app.request("/boards/01900000-0000-7000-8000-000000000002");
      const api = await app.request(`${API_PREFIX}/nowhere`);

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
