import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";

/** An npm package that a build put in its bundle, with the files its license asks to ship. */
export interface BundledPackage {
  name: string;
  version: string;
  /** The license its package.json states, or undefined when it states none. */
  license: string | undefined;
  /** Where its source lives, from package.json's `repository`, or else its `homepage`. */
  source: string | undefined;
  /** Its license and notice files, which bundling leaves behind. */
  licenseFiles: LicenseFile[];
}

export interface LicenseFile {
  fileName: string;
  text: string;
}

/** The package directory in a path: the part up to the last node_modules and the name after it. */
const PACKAGE_DIRECTORY = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/;
const LICENSE_FILE_NAME = /^(licen[cs]e|copying|notice)\b/i;
/** npm reads a bare `owner/name` repository as a GitHub one. */
const GITHUB_SHORTHAND = /^(github:)?[\w.-]+\/[\w.-]+$/;
const CODE_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".ts", ".mts", ".cts", ".json", ".map"]);

/**
 * The npm packages that bundled files come from, each once, sorted by name and version.
 *
 * Bundlers report the files they put in a bundle but drop the packages' license files, which
 * most licenses ask to ship along. This maps the files back to their packages and reads those
 * licenses. Files outside node_modules, such as the workspace's own sources and the bundler's
 * helpers, are skipped.
 *
 * @param files Paths of bundled files, absolute or relative to the working directory, as
 *   bundlers report them (Rollup's `\0` prefixes and `?` queries are ignored).
 * @throws Error when a package's package.json can't be read or lacks a name or version.
 */
export function bundledPackages(files: Iterable<string>): BundledPackage[] {
  const directories = new Set<string>();
  for (const file of files) {
    const directory = PACKAGE_DIRECTORY.exec(file.replace(/^\0/, "").replace(/\?.*$/, ""))?.[1];
    if (directory !== undefined) {
      directories.add(directory);
    }
  }
  const packages = new Map<string, BundledPackage>();
  for (const directory of directories) {
    const bundled = readPackage(directory);
    packages.set(`${bundled.name}@${bundled.version}`, bundled);
  }
  return [...packages.values()].sort(
    (a, b) => compare(a.name, b.name) || compare(a.version, b.version),
  );
}

function readPackage(directory: string): BundledPackage {
  const manifestPath = join(directory, "package.json");
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (
    typeof manifest !== "object" ||
    manifest === null ||
    !("name" in manifest && typeof manifest.name === "string") ||
    !("version" in manifest && typeof manifest.version === "string")
  ) {
    throw new Error(`${manifestPath} has no name or no version.`);
  }
  return {
    name: manifest.name,
    version: manifest.version,
    license: "license" in manifest ? licenseOf(manifest.license) : undefined,
    source: sourceOf(
      "repository" in manifest ? manifest.repository : undefined,
      "homepage" in manifest ? manifest.homepage : undefined,
    ),
    licenseFiles: readLicenseFiles(directory),
  };
}

/** The license from package.json's `license`: an SPDX expression, or `{ type }` in old ones. */
function licenseOf(field: unknown): string | undefined {
  if (typeof field === "string") {
    return field;
  }
  if (typeof field === "object" && field !== null && "type" in field) {
    return typeof field.type === "string" ? field.type : undefined;
  }
  return undefined;
}

/** A browsable address from `repository`, which may be a URL, `{ url }` or `owner/name`. */
function sourceOf(repository: unknown, homepage: unknown): string | undefined {
  const url =
    typeof repository === "object" && repository !== null && "url" in repository
      ? repository.url
      : repository;
  if (typeof url !== "string") {
    return typeof homepage === "string" ? homepage : undefined;
  }
  if (GITHUB_SHORTHAND.test(url)) {
    return `https://github.com/${url.replace(/^github:/, "")}`;
  }
  return url.replace(/^git\+/, "").replace(/\.git$/, "");
}

function readLicenseFiles(directory: string): LicenseFile[] {
  return readdirSync(directory, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        LICENSE_FILE_NAME.test(entry.name) &&
        !CODE_EXTENSIONS.has(extname(entry.name).toLowerCase()),
    )
    .map((entry) => entry.name)
    .sort(compare)
    .map((fileName) => ({
      fileName,
      text: readFileSync(join(directory, fileName), "utf8").replaceAll("\r\n", "\n").trim(),
    }));
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
