import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { bundledPackages } from "./bundled-packages.ts";

const MIT_TEXT = "MIT License\r\n\r\nCopyright (c) 2026 Someone\r\n";

/** A temporary folder holding the given files, removed after the test. */
function folderWith(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "notices-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const LEFT_PAD = "node_modules/.pnpm/left-pad@1.0.0/node_modules/left-pad";
const LEFT_PAD_WITH_PEERS = "node_modules/.pnpm/left-pad@1.0.0_react@19/node_modules/left-pad";
const TOOL = "node_modules/.pnpm/@scope+tool@2.0.0/node_modules/@scope/tool";
const BARE = "node_modules/.pnpm/bare@0.1.0/node_modules/bare";

describe("bundledPackages", () => {
  it("finds each bundled file's package once, with its license, source and license files", () => {
    const leftPad = {
      "package.json": JSON.stringify({
        name: "left-pad",
        version: "1.0.0",
        license: "MIT",
        repository: "owner/left-pad",
      }),
      LICENSE: MIT_TEXT,
      "license.js": "module.exports = 'MIT';",
      "index.js": "",
    };
    const root = folderWith({
      ...Object.fromEntries(
        [LEFT_PAD, LEFT_PAD_WITH_PEERS].flatMap((directory) =>
          Object.entries(leftPad).map(([file, content]) => [`${directory}/${file}`, content]),
        ),
      ),
      [`${TOOL}/package.json`]: JSON.stringify({
        name: "@scope/tool",
        version: "2.0.0",
        license: { type: "ISC" },
        repository: { type: "git", url: "git+https://github.com/scope/tool.git" },
      }),
      [`${TOOL}/LICENSE.md`]: "ISC License",
      [`${TOOL}/NOTICE`]: "Tool includes work by others.",
      [`${TOOL}/dist/esm/package.json`]: JSON.stringify({ type: "module" }),
      [`${TOOL}/dist/esm/index.js`]: "",
      [`${BARE}/package.json`]: JSON.stringify({
        name: "bare",
        version: "0.1.0",
        homepage: "https://bare.example",
      }),
      [`${BARE}/UNLICENSE`]: "Do as you like.",
      [`${BARE}/index.js`]: "",
      "packages/web/src/main.ts": "",
    });

    const packages = bundledPackages([
      join(root, LEFT_PAD, "index.js"),
      join(root, LEFT_PAD, "index.js"),
      join(root, LEFT_PAD_WITH_PEERS, "index.js"),
      `\0${root}/${TOOL}/dist/esm/index.js?commonjs-proxy`,
      join(root, BARE, "index.js"),
      join(root, "packages/web/src/main.ts"),
      "\0vite/preload-helper.js",
    ]);

    expect(packages).toEqual([
      {
        name: "@scope/tool",
        version: "2.0.0",
        license: "ISC",
        source: "https://github.com/scope/tool",
        licenseFiles: [
          { fileName: "LICENSE.md", text: "ISC License" },
          { fileName: "NOTICE", text: "Tool includes work by others." },
        ],
      },
      {
        name: "bare",
        version: "0.1.0",
        license: undefined,
        source: "https://bare.example",
        licenseFiles: [{ fileName: "UNLICENSE", text: "Do as you like." }],
      },
      {
        name: "left-pad",
        version: "1.0.0",
        license: "MIT",
        source: "https://github.com/owner/left-pad",
        licenseFiles: [{ fileName: "LICENSE", text: "MIT License\n\nCopyright (c) 2026 Someone" }],
      },
    ]);
  });

  it("supplies the license of packages known to be published without theirs", () => {
    const validator = "node_modules/@hono/zod-validator";
    const root = folderWith({
      [`${validator}/package.json`]: JSON.stringify({
        name: "@hono/zod-validator",
        version: "0.9.1",
        license: "MIT",
      }),
      [`${validator}/NOTICE`]: "Not a license.",
      [`${validator}/dist/index.js`]: "",
    });

    const [bundled] = bundledPackages([join(root, validator, "dist/index.js")]);

    expect(bundled?.licenseFiles).toEqual([
      { fileName: "LICENSE", text: expect.stringMatching(/^MIT License\n\nCopyright \(c\) 2022/) },
      { fileName: "NOTICE", text: "Not a license." },
    ]);
  });

  it("refuses a package whose license is nowhere to be found", () => {
    const root = folderWith({
      [`${BARE}/package.json`]: JSON.stringify({
        name: "bare",
        version: "0.1.0",
        repository: "owner/bare",
      }),
      [`${BARE}/index.js`]: "",
    });

    expect(() => bundledPackages([join(root, BARE, "index.js")])).toThrow(
      /bare is published without a license file.*https:\/\/github\.com\/owner\/bare/,
    );
  });

  it("refuses a package.json without a version", () => {
    const root = folderWith({
      [`${BARE}/package.json`]: JSON.stringify({ name: "bare" }),
      [`${BARE}/index.js`]: "",
    });

    expect(() => bundledPackages([join(root, BARE, "index.js")])).toThrow(
      /package\.json has no name or no version/,
    );
  });
});
