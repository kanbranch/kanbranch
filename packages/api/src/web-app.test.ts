import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { webApp } from "./web-app";

describe("webApp", () => {
  let root: string;
  let app: Hono;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "kanbranch-web-"));
    writeFileSync(join(root, "index.html"), "<!doctype html><title>KanBranch</title>");
    writeFileSync(join(root, "api-docs.html"), "<!doctype html><title>KanBranch API</title>");
    writeFileSync(join(root, "favicon.svg"), "<svg/>");
    mkdirSync(join(root, "assets"));
    writeFileSync(join(root, "assets", "index-abc123.js"), "console.log('app');");

    app = new Hono();
    app.get("/api/v1/boards", (c) => c.json({ items: [] }));
    app.get("/health", (c) => c.json({ status: "ok" }));
    app.use(webApp(root));
    app.notFound((c) => c.json({ title: "Not Found" }, 404));
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("serves the app's page at the root, to be checked on each visit", async () => {
    const response = await app.request("/");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/html");
    expect(response.headers.get("Cache-Control")).toBe("no-cache");
    expect(await response.text()).toContain("<title>KanBranch</title>");
  });

  it("serves the page for the app's own routes, where its router takes over", async () => {
    const response = await app.request("/boards/01900000-0000-7000-8000-000000000002/tree");

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("<title>KanBranch</title>");
  });

  it("serves pages of their own without their .html", async () => {
    const response = await app.request("/api-docs");

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-cache");
    expect(await response.text()).toContain("<title>KanBranch API</title>");
  });

  it("serves built assets for a year, and other files to be checked", async () => {
    const asset = await app.request("/assets/index-abc123.js");
    const icon = await app.request("/favicon.svg");

    expect(asset.status).toBe(200);
    expect(asset.headers.get("Content-Type")).toContain("javascript");
    expect(asset.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(icon.headers.get("Cache-Control")).toBe("no-cache");
  });

  it("answers 404 for missing files instead of the page", async () => {
    expect((await app.request("/assets/index-old999.js")).status).toBe(404);
  });

  it("answers 404 for well-known metadata, which clients would misread the page as", async () => {
    const response = await app.request("/.well-known/oauth-protected-resource");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ title: "Not Found" });
  });

  it("leaves the API alone, its unknown routes included", async () => {
    expect(await (await app.request("/api/v1/boards")).json()).toEqual({ items: [] });
    expect(await (await app.request("/health")).json()).toEqual({ status: "ok" });

    const unknown = await app.request("/api/v1/nowhere");
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ title: "Not Found" });
  });

  it("refuses paths that climb out of its folder", async () => {
    const response = await app.request("/assets/..%2f..%2findex.html");

    expect(response.status).toBe(404);
  });

  it("fails at once on a folder without the app", () => {
    expect(() => webApp(join(root, "assets"))).toThrow(/no index\.html/);
  });
});
