import { z } from "@hono/zod-openapi";

export interface Config {
  readonly databaseUrl: string;
  /** Interface to listen on. Defaults to loopback; containers set 0.0.0.0. */
  readonly host: string;
  readonly port: number;
}

const environmentSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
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
  };
}
