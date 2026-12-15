import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { thirdPartyNotices } from "./third-party-notices.ts";

/** The repository root, whose `.env` the API reads too. */
const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/**
 * Where `pnpm dev:api` listens: the `PORT` it takes from the environment or the root `.env`,
 * 3000 by default. The dev server forwards `/api` there, so no CORS is needed.
 */
function devApiOrigin(mode: string): string {
  const port = loadEnv(mode, REPO_ROOT, "").PORT ?? "3000";
  if (!/^\d+$/.test(port)) {
    throw new Error(`PORT must be the API's port number, not "${port}".`);
  }
  return `http://127.0.0.1:${port}`;
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), thirdPartyNotices()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/api": devApiOrigin(mode) },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    // Vitest empties stylesheets, also those imported as text, unless told otherwise.
    css: { include: [/\.css\?raw$/] },
  },
}));
