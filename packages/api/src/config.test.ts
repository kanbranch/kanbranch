import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig, REPOSITORY_URL } from "./config";
import { DEFAULT_LIMITS } from "./limits";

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
      sourceUrl: REPOSITORY_URL,
      auth: {
        secret: REQUIRED.AUTH_SECRET,
        publicUrl: REQUIRED.PUBLIC_URL,
        signUps: "open",
        emailConfirmation: "optional",
      },
      proxyHops: 0,
      deletedKeepDays: 30,
      limits: DEFAULT_LIMITS,
    });
  });

  it("takes other limits on what accounts make and ask, each on its own", () => {
    const { limits } = loadConfig({
      ...REQUIRED,
      MAX_WORKSPACES_PER_PERSON: "3",
      MAX_REQUESTS_PER_MINUTE: "600",
    });
    expect(limits).toEqual({ ...DEFAULT_LIMITS, workspaces: 3, requestsPerMinute: 600 });
    for (const wrong of ["0", "", "1.5", "many"]) {
      expect(String(configError({ ...REQUIRED, MAX_CARDS_PER_BOARD: wrong }))).toContain(
        "MAX_CARDS_PER_BOARD",
      );
    }
  });

  it("reads how many proxies requests pass through", () => {
    expect(loadConfig({ ...REQUIRED, PROXY_HOPS: "2" }).proxyHops).toBe(2);
    expect(String(configError({ ...REQUIRED, PROXY_HOPS: "-1" }))).toContain("PROXY_HOPS");
  });

  it("reads for how many days deletions are kept, at least one", () => {
    expect(loadConfig({ ...REQUIRED, DELETED_KEEP_DAYS: "90" }).deletedKeepDays).toBe(90);
    expect(String(configError({ ...REQUIRED, DELETED_KEEP_DAYS: "0" }))).toContain(
      "DELETED_KEEP_DAYS",
    );
  });

  it("reads who may sign up", () => {
    expect(loadConfig({ ...REQUIRED, SIGN_UPS: "invited" }).auth.signUps).toBe("invited");
    expect(loadConfig({ ...REQUIRED, EMAIL_CONFIRMATION: "required" }).auth.emailConfirmation).toBe(
      "required",
    );
    expect(String(configError({ ...REQUIRED, SIGN_UPS: "closed" }))).toContain("SIGN_UPS");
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

  it("takes a web address for the source code, KanBranch's own unless set", () => {
    const sourceUrl = "https://git.example.com/kanbranch";
    expect(loadConfig(REQUIRED).sourceUrl).toBe(REPOSITORY_URL);
    expect(loadConfig({ ...REQUIRED, SOURCE_URL: sourceUrl }).sourceUrl).toBe(sourceUrl);
    expect(String(configError({ ...REQUIRED, SOURCE_URL: "javascript:alert(1)" }))).toContain(
      "SOURCE_URL",
    );
  });

  it("reads where people write to for help, if anywhere", () => {
    const supportEmail = "help@example.com";
    expect(loadConfig(REQUIRED).supportEmail).toBeUndefined();
    expect(loadConfig({ ...REQUIRED, SUPPORT_EMAIL: supportEmail }).supportEmail).toBe(
      supportEmail,
    );
    expect(String(configError({ ...REQUIRED, SUPPORT_EMAIL: "help" }))).toContain("SUPPORT_EMAIL");
  });

  it("sends email through SMTP when given a server and a sender, and logs it otherwise", () => {
    const mail = {
      SMTP_URL: "smtps://user:secret@smtp.example.com",
      MAIL_FROM: "KanBranch <kb@example.com>",
    };
    expect(loadConfig(REQUIRED).smtp).toBeUndefined();
    expect(loadConfig({ ...REQUIRED, ...mail }).smtp).toEqual({
      url: mail.SMTP_URL,
      from: mail.MAIL_FROM,
    });
    expect(String(configError({ ...REQUIRED, SMTP_URL: mail.SMTP_URL }))).toContain("MAIL_FROM");
    expect(
      String(configError({ ...REQUIRED, ...mail, SMTP_URL: "http://smtp.example.com" })),
    ).toContain("SMTP_URL");
  });

  it("signs people in through an OIDC provider when given all it needs", () => {
    const provider = {
      OIDC_ISSUER: "https://id.example.com/realms/acme",
      OIDC_CLIENT_ID: "kanbranch",
      OIDC_CLIENT_SECRET: "secret",
    };
    expect(loadConfig(REQUIRED).auth.oidc).toBeUndefined();
    expect(loadConfig({ ...REQUIRED, ...provider, OIDC_NAME: "Acme" }).auth.oidc).toEqual({
      issuer: provider.OIDC_ISSUER,
      clientId: "kanbranch",
      clientSecret: "secret",
      name: "Acme",
    });

    const error = String(configError({ ...REQUIRED, OIDC_ISSUER: provider.OIDC_ISSUER }));
    expect(error).toContain("OIDC_CLIENT_ID");
    expect(error).toContain("OIDC_CLIENT_SECRET");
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
