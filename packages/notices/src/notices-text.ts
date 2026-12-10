import type { BundledPackage } from "./bundled-packages.ts";

const SEPARATOR = "-".repeat(80);

/**
 * The third-party notices for a bundle: each package with its license and license files.
 *
 * @param title What bundles the packages, such as "KanBranch server"; it heads the text.
 * @param packages The bundled packages, from `bundledPackages`.
 * @returns Plain text, to ship next to the bundle.
 */
export function noticesText(title: string, packages: readonly BundledPackage[]): string {
  const intro = `${title}: third-party software\n\nThis bundle includes the following packages, each under its own license.`;
  const sections = packages.map((bundled) =>
    [
      `${bundled.name} ${bundled.version}`,
      `License: ${bundled.license ?? "not stated in its package.json"}`,
      ...(bundled.source === undefined ? [] : [`Source: ${bundled.source}`]),
      ...(bundled.licenseFiles.length === 0
        ? ["\nNo license file comes with this package; its source has the license text."]
        : bundled.licenseFiles.map((file) => `\n${file.text}`)),
    ].join("\n"),
  );
  return `${[intro, ...sections].join(`\n\n${SEPARATOR}\n\n`)}\n`;
}
