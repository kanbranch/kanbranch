import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config";

const DATABASE_URL = "postgres://user:secret@localhost:5432/kanbranch";

describe("loadConfig", () => {
  it("uses loopback and port 3000 by default", () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      databaseUrl: DATABASE_URL,
      host: "127.0.0.1",
      port: 3000,
    });
  });

  it("reads HOST and PORT", () => {
    expect(loadConfig({ DATABASE_URL, HOST: "0.0.0.0", PORT: "8080" })).toMatchObject({
      host: "0.0.0.0",
      port: 8080,
    });
  });

  it("names every invalid variable", () => {
    const error = (() => {
      try {
        loadConfig({ DATABASE_URL: "mysql://localhost/db", PORT: "99999" });
      } catch (caught) {
        return caught;
      }
      throw new Error("Expected loadConfig to throw.");
    })();

    expect(error).toBeInstanceOf(ConfigError);
    expect(String(error)).toContain("DATABASE_URL");
    expect(String(error)).toContain("PORT");
  });

  it("requires DATABASE_URL", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});
