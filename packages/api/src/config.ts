import { z } from "@hono/zod-openapi";
import type { AuthSettings } from "./auth";

export interface Config {
  readonly databaseUrl: string;
  /** Interface to listen on. Defaults to loopback; containers set 0.0.0.0. */
  readonly host: string;
  readonly port: number;
  readonly auth: AuthSettings;
}

/** Better Auth's own floor for a secret it signs cookies with. */
const MIN_SECRET_LENGTH = 32;

const environmentSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  AUTH_SECRET: z
    .string()
    .min(MIN_SECRET_LENGTH, `Use at least ${MIN_SECRET_LENGTH} random characters.`),
  PUBLIC_URL: z.url({ protocol: /^https?$/ }),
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
  };
}
