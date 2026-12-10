import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bundledPackages, noticesText } from "@kanbranch/notices";
import { build } from "esbuild";

// Bundles the server, workspace packages and dependencies included, into dist/server.js, so
// the production image needs neither node_modules nor TypeScript. Bundling leaves the
// dependencies' license files behind, so their notices go into dist/third-party-notices.txt.

const result = await build({
  entryPoints: [fileURLToPath(new URL("./server.ts", import.meta.url))],
  outfile: fileURLToPath(new URL("../dist/server.js", import.meta.url)),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  metafile: true,
  // CommonJS dependencies call require(), which ES modules lack.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: "info",
});

const bundledFiles = Object.values(result.metafile.outputs).flatMap((output) =>
  Object.entries(output.inputs)
    .filter(([, input]) => input.bytesInOutput > 0)
    .map(([path]) => path),
);
writeFileSync(
  new URL("../dist/third-party-notices.txt", import.meta.url),
  noticesText("KanBranch server", bundledPackages(bundledFiles)),
);
