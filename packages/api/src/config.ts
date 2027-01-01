import { z } from "@hono/zod-openapi";
import type { AuthSettings } from "./auth";
import { DEFAULT_DELETED_KEEP_DAYS } from "./deletion-expiry";
import { EMAIL_CONFIRMATIONS } from "./email-confirmation";
import { DEFAULT_LIMITS, type Limits } from "./limits";
import type { SmtpSettings } from "./mail";
import type { OidcSettings } from "./oidc";
import { SIGN_UP_POLICIES } from "./sign-ups";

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
  readonly sourceUrl: string;
  /** Where people write to for help, shown to anyone who opens the app. */
  readonly supportEmail: string | undefined;
  /** The SMTP server that sends account emails. Without it, they go to the log. */
  readonly smtp: SmtpSettings | undefined;
  /** How many proxies requests pass through before the server, each adding to X-Forwarded-For. */
  readonly proxyHops: number;
  /** For how many days what is deleted from boards can be restored. */
  readonly deletedKeepDays: number;
  /** What accounts may make and ask of the server. */
  readonly limits: Limits;
}

/** Where KanBranch's own source code is, which a server nobody changed links to. */
export const REPOSITORY_URL = "https://github.com/kanbranch/kanbranch";

/** Better Auth's own floor for a secret it signs cookies with. */
const MIN_SECRET_LENGTH = 32;

/** A limit on what accounts make or ask, which is `standard` unless set. */
const limit = (standard: number) => z.coerce.number().int().min(1).default(standard);

/** What signing in through an OIDC provider needs, all or none. */
const OIDC_VARIABLES = ["OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET"] as const;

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
    SOURCE_URL: z.url({ protocol: /^https?$/ }).default(REPOSITORY_URL),
    SUPPORT_EMAIL: z.email().optional(),
    SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
    MAIL_FROM: z.string().trim().min(1).optional(),
    OIDC_ISSUER: z.url({ protocol: /^https?$/ }).optional(),
    OIDC_CLIENT_ID: z.string().min(1).optional(),
    OIDC_CLIENT_SECRET: z.string().min(1).optional(),
    OIDC_NAME: z.string().trim().min(1).max(40).default("single sign-on"),
    SIGN_UPS: z.enum(SIGN_UP_POLICIES).default("open"),
    EMAIL_CONFIRMATION: z.enum(EMAIL_CONFIRMATIONS).default("optional"),
    PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
    // At least a day, as undoing a delete restores too.
    DELETED_KEEP_DAYS: z.coerce
      .number()
      .int()
      .min(1)
      .max(36_500)
      .default(DEFAULT_DELETED_KEEP_DAYS),
    MAX_WORKSPACES_PER_PERSON: limit(DEFAULT_LIMITS.workspaces),
    MAX_BOARDS_PER_WORKSPACE: limit(DEFAULT_LIMITS.boards),
    MAX_AGENTS_PER_WORKSPACE: limit(DEFAULT_LIMITS.agents),
    MAX_TOKENS_PER_AGENT: limit(DEFAULT_LIMITS.tokens),
    MAX_TAGS_PER_WORKSPACE: limit(DEFAULT_LIMITS.tags),
    MAX_LEVELS_PER_SCALE: limit(DEFAULT_LIMITS.levels),
    MAX_COLUMNS_PER_BOARD: limit(DEFAULT_LIMITS.columns),
    MAX_CARDS_PER_BOARD: limit(DEFAULT_LIMITS.cards),
    MAX_REQUESTS_PER_MINUTE: limit(DEFAULT_LIMITS.requestsPerMinute),
  })
  .refine(({ SMTP_URL, MAIL_FROM }) => SMTP_URL === undefined || MAIL_FROM !== undefined, {
    path: ["MAIL_FROM"],
    message: "Set it with SMTP_URL: who emails come from, e.g. KanBranch <kanbranch@example.com>.",
  })
  .superRefine((environment, context) => {
    const given = OIDC_VARIABLES.filter((variable) => environment[variable] !== undefined);
    if (given.length === 0) {
      return;
    }
    for (const variable of OIDC_VARIABLES) {
      if (!given.includes(variable)) {
        context.addIssue({
          code: "custom",
          path: [variable],
          message: `Set it with ${given.join(" and ")}, as your OIDC provider gives it.`,
        });
      }
    }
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
    auth: {
      secret: result.data.AUTH_SECRET,
      publicUrl: result.data.PUBLIC_URL,
      oidc: oidcOf(result.data),
      signUps: result.data.SIGN_UPS,
      emailConfirmation: result.data.EMAIL_CONFIRMATION,
    },
    webRoot: result.data.WEB_ROOT,
    migrationsDir: result.data.MIGRATIONS_DIR,
    sourceUrl: result.data.SOURCE_URL,
    supportEmail: result.data.SUPPORT_EMAIL,
    smtp:
      result.data.SMTP_URL === undefined || result.data.MAIL_FROM === undefined
        ? undefined
        : { url: result.data.SMTP_URL, from: result.data.MAIL_FROM },
    proxyHops: result.data.PROXY_HOPS,
    deletedKeepDays: result.data.DELETED_KEEP_DAYS,
    limits: {
      workspaces: result.data.MAX_WORKSPACES_PER_PERSON,
      boards: result.data.MAX_BOARDS_PER_WORKSPACE,
      agents: result.data.MAX_AGENTS_PER_WORKSPACE,
      tokens: result.data.MAX_TOKENS_PER_AGENT,
      tags: result.data.MAX_TAGS_PER_WORKSPACE,
      levels: result.data.MAX_LEVELS_PER_SCALE,
      columns: result.data.MAX_COLUMNS_PER_BOARD,
      cards: result.data.MAX_CARDS_PER_BOARD,
      requestsPerMinute: result.data.MAX_REQUESTS_PER_MINUTE,
    },
  };
}

function oidcOf({
  OIDC_ISSUER: issuer,
  OIDC_CLIENT_ID: clientId,
  OIDC_CLIENT_SECRET: clientSecret,
  OIDC_NAME: name,
}: z.output<typeof environmentSchema>): OidcSettings | undefined {
  return issuer === undefined || clientId === undefined || clientSecret === undefined
    ? undefined
    : { issuer, clientId, clientSecret, name };
}
