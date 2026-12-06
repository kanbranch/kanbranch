import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config";

describe("loadConfig", () => {
  it("reads the address and token, without a trailing slash", () => {
    expect(
      loadConfig({ KANBRANCH_URL: "https://kanbranch.example.com/", KANBRANCH_TOKEN: "kb_abc" }),
    ).toEqual({ apiUrl: "https://kanbranch.example.com", token: "kb_abc" });
  });

  it("names every missing or invalid variable", () => {
    const load = () => loadConfig({ KANBRANCH_URL: "ftp://example.com" });

    expect(load).toThrow(ConfigError);
    expect(load).toThrow(/KANBRANCH_URL[\s\S]*KANBRANCH_TOKEN/);
  });
});
