import { describe, expect, it } from "vitest";
import { noticesText } from "./notices-text.ts";

describe("noticesText", () => {
  it("lists each package with its license, source and license files", () => {
    const text = noticesText("KanBranch server", [
      {
        name: "left-pad",
        version: "1.0.0",
        license: "MIT",
        source: "https://github.com/owner/left-pad",
        licenseFiles: [
          { fileName: "LICENSE", text: "MIT License" },
          { fileName: "NOTICE", text: "Thanks to others." },
        ],
      },
      {
        name: "bare",
        version: "0.1.0",
        license: undefined,
        source: undefined,
        licenseFiles: [{ fileName: "LICENSE", text: "Do as you like." }],
      },
    ]);

    const separator = "-".repeat(80);
    expect(text).toBe(
      [
        "KanBranch server: third-party software",
        "",
        "This bundle includes the following packages, each under its own license.",
        "",
        separator,
        "",
        "left-pad 1.0.0",
        "License: MIT",
        "Source: https://github.com/owner/left-pad",
        "",
        "MIT License",
        "",
        "Thanks to others.",
        "",
        separator,
        "",
        "bare 0.1.0",
        "License: not stated in its package.json",
        "",
        "Do as you like.",
        "",
      ].join("\n"),
    );
  });
});
