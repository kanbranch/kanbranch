import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { bundledPackages, noticesText } from "@kanbranch/notices";
import { compile } from "@tailwindcss/node";
import type { Plugin } from "vite";

const APP_STYLESHEET = /^[^?]*\.css(\?|$)/;

/**
 * Adds `third-party-notices.txt` to the build: the licenses of the packages in the bundle, which
 * bundling otherwise leaves behind. The API serves it with the rest of the build.
 *
 * Packages are found from the modules in each chunk, the files behind emitted assets such as
 * fonts, and the stylesheets Tailwind inlines into the app's CSS. Those never become modules, so
 * each of the app's stylesheets is compiled again to record what it reads.
 */
export function thirdPartyNotices(): Plugin {
  const stylesheetFiles = new Set<string>();
  let root = process.cwd();
  return {
    name: "kanbranch:third-party-notices",
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    async transform(_code, id) {
      if (!APP_STYLESHEET.test(id) || id.includes("node_modules")) {
        return;
      }
      const path = id.replace(/\?.*$/, "");
      await compile(await readFile(path, "utf8"), {
        base: dirname(path),
        from: path,
        onDependency: (file) => stylesheetFiles.add(file),
      });
    },
    generateBundle(_options, bundle) {
      const files = [...stylesheetFiles];
      for (const output of Object.values(bundle)) {
        if (output.type === "chunk") {
          for (const [id, rendered] of Object.entries(output.modules)) {
            if (rendered.renderedLength > 0) {
              files.push(id);
            }
          }
        } else {
          files.push(...output.originalFileNames.map((name) => resolve(root, name)));
        }
      }
      this.emitFile({
        type: "asset",
        fileName: "third-party-notices.txt",
        source: noticesText("KanBranch web app", bundledPackages(files)),
      });
    },
  };
}
