import { createDatabase, type DatabaseConnection } from "@kanbranch/db";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API_PREFIX, createApp } from "./app";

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
    const response = await createApp({ db: connection.db }).request("/health");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", database: "unreachable" });
    expect(warn).toHaveBeenCalledOnce();
  });

  it("serves an OpenAPI 3.1 document listing its routes", async () => {
    const response = await createApp({ db: connection.db }).request(`${API_PREFIX}/openapi.json`);

    expect(response.status).toBe(200);
    const document = (await response.json()) as { paths: Record<string, unknown> };
    expect(document).toMatchObject({ openapi: "3.1.0", info: { title: "KanBranch API" } });
    expect(Object.keys(document.paths)).toContain("/health");
  });

  it("answers unknown routes with a 404 problem", async () => {
    const response = await createApp({ db: connection.db }).request("/nowhere", {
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
    const response = await createApp({ db: connection.db }).request("/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "ok" });
  });
});
