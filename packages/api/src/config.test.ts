import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config";

const REQUIRED = {
  DATABASE_URL: "postgres://user:secret@localhost:5432/kanbranch",
  AUTH_SECRET: "a".repeat(32),
  PUBLIC_URL: "https://kanbranch.example.com",
};

function configError(environment: Record<string, string>): unknown {
  try {
    loadConfig(environment);
  } catch (caught) {
    return caught;
  }
  throw new Error("Expected loadConfig to throw.");
}

describe("loadConfig", () => {
  it("uses loopback and port 3000 by default", () => {
    expect(loadConfig(REQUIRED)).toEqual({
      databaseUrl: REQUIRED.DATABASE_URL,
      host: "127.0.0.1",
      port: 3000,
      auth: { secret: REQUIRED.AUTH_SECRET, publicUrl: REQUIRED.PUBLIC_URL },
    });
  });

  it("reads HOST and PORT", () => {
    expect(loadConfig({ ...REQUIRED, HOST: "0.0.0.0", PORT: "8080" })).toMatchObject({
      host: "0.0.0.0",
      port: 8080,
    });
  });

  it("leaves the web app and migrations to development tools unless given", () => {
    expect(loadConfig(REQUIRED)).toMatchObject({ webRoot: undefined, migrationsDir: undefined });
    expect(
      loadConfig({ ...REQUIRED, WEB_ROOT: "/app/web", MIGRATIONS_DIR: "/app/migrations" }),
    ).toMatchObject({ webRoot: "/app/web", migrationsDir: "/app/migrations" });
  });

  it("names every invalid variable", () => {
    const error = configError({
      ...REQUIRED,
      DATABASE_URL: "mysql://localhost/db",
      PORT: "99999",
      AUTH_SECRET: "short",
      PUBLIC_URL: "ftp://example.com",
    });

    expect(error).toBeInstanceOf(ConfigError);
    for (const variable of ["DATABASE_URL", "PORT", "AUTH_SECRET", "PUBLIC_URL"]) {
      expect(String(error)).toContain(variable);
    }
  });

  it("requires the database, the auth secret and the public URL", () => {
    const error = String(configError({}));
    for (const variable of ["DATABASE_URL", "AUTH_SECRET", "PUBLIC_URL"]) {
      expect(error).toContain(variable);
    }
  });
});
