import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// Bundles the server, workspace packages and dependencies included, into dist/server.js, so
// the production image needs neither node_modules nor TypeScript.

await build({
  entryPoints: [fileURLToPath(new URL("./server.ts", import.meta.url))],
  outfile: fileURLToPath(new URL("../dist/server.js", import.meta.url)),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  // CommonJS dependencies call require(), which ES modules lack.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: "info",
});
