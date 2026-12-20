import { existsSync } from "node:fs";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import type { MiddlewareHandler } from "hono";

/** Vite names files under `assets/` by their content, so they never change. */
const ASSET_CACHE = "public, max-age=31536000, immutable";
/** Anything else, `index.html` above all, must be checked on each visit to pick up releases. */
const PAGE_CACHE = "no-cache";

const nothing = async (): Promise<void> => {};

/**
 * Serves the web app's build from `root`, so one server answers both the app and its API.
 *
 * Files are served as they are, and pages of their own without `.html`, such as `/api-docs`
 * from `api-docs.html`. Other paths outside `/api`, except those that look like files and
 * `/.well-known/` ones, get `index.html`, where the app's router takes over. Everything else
 * falls through, so the API's own 404s stay problems.
 *
 * @param root The folder `vite build` wrote, holding `index.html`.
 * @throws Error if `root` has no `index.html`, so a wrong path fails at startup.
 */
export function webApp(root: string): MiddlewareHandler {
  if (!existsSync(join(root, "index.html"))) {
    throw new Error(`The web app's build has no index.html in ${root}.`);
  }
  const files = serveStatic({ root });
  const ownPages = serveStatic({ root, rewriteRequestPath: (path) => `${path}.html` });
  const page = serveStatic({ root, path: "index.html" });

  return async (c, next) => {
    const { path } = c.req;
    if (path === "/api" || path.startsWith("/api/")) {
      return next();
    }
    const file = await files(c, nothing);
    if (file !== undefined) {
      file.headers.set("Cache-Control", path.startsWith("/assets/") ? ASSET_CACHE : PAGE_CACHE);
      return file;
    }
    const looksLikeFile = path.slice(path.lastIndexOf("/") + 1).includes(".");
    if (looksLikeFile || isWellKnown(path)) {
      return next();
    }
    const app = (await ownPages(c, nothing)) ?? (await page(c, nothing));
    if (app === undefined) {
      return next();
    }
    app.headers.set("Cache-Control", PAGE_CACHE);
    return app;
  };
}

/**
 * Clients look for metadata under `/.well-known/`, such as MCP clients for OAuth settings
 * after a 401: they must get a 404, not the app's page.
 */
function isWellKnown(path: string): boolean {
  return path === "/.well-known" || path.startsWith("/.well-known/");
}
