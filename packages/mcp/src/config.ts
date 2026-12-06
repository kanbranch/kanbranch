import { z } from "zod";

export interface Config {
  /** Origin of the KanBranch deployment, without a trailing slash. */
  readonly apiUrl: string;
  /** The agent's API token. */
  readonly token: string;
}

const environmentSchema = z.object({
  KANBRANCH_URL: z.url({
    protocol: /^https?$/,
    error: "Set it to the address of your KanBranch, e.g. http://127.0.0.1:3000.",
  }),
  KANBRANCH_TOKEN: z
    .string({ error: "Set it to an agent's API token, from the workspace's Agents page." })
    .min(1, "Set it to an agent's API token, from the workspace's Agents page."),
});

export class ConfigError extends Error {
  override name = "ConfigError";
}

/**
 * Reads the server configuration from environment variables, which MCP clients set when they
 * start the server.
 *
 * @throws ConfigError listing every missing or invalid variable.
 */
export function loadConfig(environment: Record<string, string | undefined>): Config {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    throw new ConfigError(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return {
    apiUrl: result.data.KANBRANCH_URL.replace(/\/+$/, ""),
    token: result.data.KANBRANCH_TOKEN,
  };
}
