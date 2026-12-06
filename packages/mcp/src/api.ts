import { type ApiClient, createApiClient } from "@kanbranch/api-client";
import type { Config } from "./config";

/**
 * The API client tool calls go through, acting as the agent whose token `config` holds.
 * Network failures name the address, since agents relay them to people who must fix it.
 *
 * @param send Sends the requests. Defaults to the global `fetch`; tests pass a fake.
 */
export function connectApi(
  config: Config,
  send: (request: Request) => Promise<Response> = (request) => fetch(request),
): ApiClient {
  return createApiClient({
    baseUrl: config.apiUrl,
    token: config.token,
    fetch: async (request) => {
      try {
        return await send(request);
      } catch (error) {
        throw new Error(`Could not reach KanBranch at ${config.apiUrl}: ${reasonOf(error)}`, {
          cause: error,
        });
      }
    },
  });
}

/** Node's fetch reports "fetch failed" and keeps the useful part, e.g. ECONNREFUSED, in `cause`. */
function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  return error.cause instanceof Error ? error.cause.message : error.message;
}
