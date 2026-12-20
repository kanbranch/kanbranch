import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { chunkSizeLimit } from "./chunk-size-limit.ts";
import { thirdPartyNotices } from "./third-party-notices.ts";

/** The repository root, whose `.env` the API reads too. */
const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/**
 * Where `pnpm dev:api` listens: the `PORT` it takes from the environment or the root `.env`,
 * 3000 by default. The dev server forwards paths under `/api/` there, so no CORS is needed.
 */
function devApiOrigin(mode: string): string {
  const port = loadEnv(mode, REPO_ROOT, "").PORT ?? "3000";
  if (!/^\d+$/.test(port)) {
    throw new Error(`PORT must be the API's port number, not "${port}".`);
  }
  return `http://127.0.0.1:${port}`;
}

/**
 * Matches modules of the packages named, whatever their version, where pnpm puts them.
 *
 * @param names Package names, or patterns of them such as `micromark[^/]*`.
 */
function packages(...names: string[]): RegExp {
  return new RegExp(`[\\\\/]node_modules[\\\\/](?:${names.join("|")})[\\\\/]`);
}

/**
 * Libraries every page of the app loads, each family in a chunk of its own, so a release that
 * changes only the app's own code keeps them cached, and no chunk passes 500 kB (`chunkSizeLimit`).
 * Libraries only a lazy part loads, such as React Flow for the tree, stay in that part's chunk.
 * Each family is split by the entries and lazy parts that load its modules (`entriesAware`), so
 * the API reference, which shares a few, loads none of the others, nor the app any of its own.
 */
const LIBRARY_CHUNKS = [
  { name: "react", test: packages("react", "react-dom", "scheduler") },
  {
    name: "ui",
    test: packages("@base-ui/[^/]+", "@floating-ui/[^/]+", "tabbable", "sonner", "lucide-react"),
  },
  {
    name: "markdown",
    test: packages(
      "react-markdown",
      "remark-[^/]+",
      "micromark[^/]*",
      "mdast-[^/]+",
      "hast-[^/]+",
      "unist-[^/]+",
      "unified",
      "vfile[^/]*",
    ),
  },
  {
    name: "data",
    test: packages(
      "@tanstack/[^/]+",
      "zod",
      "better-auth",
      "@better-auth/[^/]+",
      "@better-fetch/[^/]+",
    ),
  },
  { name: "dnd", test: packages("@dnd-kit/[^/]+") },
].map((group) => ({ ...group, entriesAware: true }));

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), thirdPartyNotices(), chunkSizeLimit("app", 500)],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    // In its place, chunkSizeLimit checks the app's chunks alone: the API reference's library
    // ships modules bigger than that, which no chunking splits.
    chunkSizeWarningLimit: Number.POSITIVE_INFINITY,
    rolldownOptions: {
      // The API's reference is a page of its own, whose library's styles stay off the app's.
      input: {
        app: fileURLToPath(new URL("./index.html", import.meta.url)),
        "api-docs": fileURLToPath(new URL("./api-docs.html", import.meta.url)),
      },
      output: {
        codeSplitting: { groups: LIBRARY_CHUNKS },
        // Split families are named after every part that loads them; their family is enough.
        chunkFileNames: (chunk) => `assets/${chunk.name.split("~")[0]}-[hash].js`,
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    // Only paths under /api/, not pages beside it such as /api-docs.
    proxy: { "/api/": devApiOrigin(mode) },
  },
  test: {
    environment: "jsdom",
    // jsdom has no web workers, so ELK lays trees out in the tests' own thread.
    alias: [
      {
        find: /^elkjs\/lib\/elk-api\.js$/,
        replacement: fileURLToPath(new URL("./src/in-thread-elk.ts", import.meta.url)),
      },
    ],
    setupFiles: ["./src/test-setup.ts"],
    // Vitest empties stylesheets, also those imported as text, unless told otherwise.
    css: { include: [/\.css\?raw$/] },
  },
}));
