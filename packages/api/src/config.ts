import { z } from "@hono/zod-openapi";
import type { AuthSettings } from "./auth";
import type { SmtpSettings } from "./mail";

export interface Config {
  readonly databaseUrl: string;
  /** Interface to listen on. Defaults to loopback; containers set 0.0.0.0. */
  readonly host: string;
  readonly port: number;
  readonly auth: AuthSettings;
  /** The web app's build to serve beside the API. Development leaves it out: Vite serves it. */
  readonly webRoot: string | undefined;
  /** Migrations to apply on startup. Development leaves it out and runs `pnpm db:migrate`. */
  readonly migrationsDir: string | undefined;
  /** Where the source code of this very server is, for the app to link to. */
  readonly sourceUrl: string | undefined;
  /** The SMTP server that sends account emails. Without it, they go to the log. */
  readonly smtp: SmtpSettings | undefined;
  /** How many proxies requests pass through before the server, each adding to X-Forwarded-For. */
  readonly proxyHops: number;
}

/** Better Auth's own floor for a secret it signs cookies with. */
const MIN_SECRET_LENGTH = 32;

const environmentSchema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    HOST: z.string().min(1).default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    AUTH_SECRET: z
      .string()
      .min(MIN_SECRET_LENGTH, `Use at least ${MIN_SECRET_LENGTH} random characters.`),
    PUBLIC_URL: z.url({ protocol: /^https?$/ }),
    WEB_ROOT: z.string().min(1).optional(),
    MIGRATIONS_DIR: z.string().min(1).optional(),
    SOURCE_URL: z.url({ protocol: /^https?$/ }).optional(),
    SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
    MAIL_FROM: z.string().trim().min(1).optional(),
    PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  })
  .refine(({ SMTP_URL, MAIL_FROM }) => SMTP_URL === undefined || MAIL_FROM !== undefined, {
    path: ["MAIL_FROM"],
    message: "Set it with SMTP_URL: who emails come from, e.g. KanBranch <kanbranch@example.com>.",
  });

export class ConfigError extends Error {
  override name = "ConfigError";
}

/**
 * Reads the server configuration from environment variables.
 *
 * @throws ConfigError listing every missing or invalid variable.
 */
export function loadConfig(environment: Record<string, string | undefined>): Config {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    throw new ConfigError(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return {
    databaseUrl: result.data.DATABASE_URL,
    host: result.data.HOST,
    port: result.data.PORT,
    auth: { secret: result.data.AUTH_SECRET, publicUrl: result.data.PUBLIC_URL },
    webRoot: result.data.WEB_ROOT,
    migrationsDir: result.data.MIGRATIONS_DIR,
    sourceUrl: result.data.SOURCE_URL,
    smtp:
      result.data.SMTP_URL === undefined || result.data.MAIL_FROM === undefined
        ? undefined
        : { url: result.data.SMTP_URL, from: result.data.MAIL_FROM },
    proxyHops: result.data.PROXY_HOPS,
  };
}
