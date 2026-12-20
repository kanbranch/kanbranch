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

/**
 * Matches modules of the packages named, whatever their version, where pnpm puts them.
 *
 * @param names Package names, or patterns of them such as `micromark[^/]*`.
 */
function packages(...names: string[]): RegExp {
  return new RegExp(`[\\\\/]node_modules[\\\\/](?:${names.join("|")})[\\\\/]`);
}

/**
 * Libraries every page loads, each family in a chunk of its own, so a release that changes only
 * the app's own code keeps them cached, and no chunk passes Vite's 500 kB warning. Libraries only
 * a lazy part loads, such as React Flow for the tree, stay in that part's chunk.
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
];

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), thirdPartyNotices()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  build: {
    rolldownOptions: { output: { codeSplitting: { groups: LIBRARY_CHUNKS } } },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/api": devApiOrigin(mode) },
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
