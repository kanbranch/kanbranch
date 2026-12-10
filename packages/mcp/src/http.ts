import { createMcpHandler } from "@modelcontextprotocol/server";
import { connectApi } from "./api";
import { createKanbranchServer } from "./server";

/** The agent an HTTP request comes from, as the server mounting the handler found it. */
export interface Agent {
  readonly agentId: string;
  /** The API token the agent sent, which its tools call the API with. */
  readonly token: string;
}

/** KanBranch's MCP server over Streamable HTTP. */
export interface KanbranchHttpHandler {
  /**
   * Answers one MCP request from `agent`. The caller checks the agent's token first: the
   * handler trusts it.
   */
  fetch(request: Request, agent: Agent): Promise<Response>;
  /** Ends open MCP streams, so the HTTP server can close. */
  close(): Promise<void>;
}

/**
 * Serves the MCP server over Streamable HTTP, so agents connect by URL with their API token
 * instead of running it themselves. Each request gets a server whose tools call the API as the
 * agent that sent it, at the request's own origin.
 *
 * @param send Sends the tools' API requests. The API mounting the handler passes its own app,
 *   so they never leave the process.
 * @param onError Reports errors that no response can carry, such as a broken stream.
 */
export function createKanbranchHttpHandler(
  send: (request: Request) => Promise<Response>,
  onError: (error: Error) => void,
): KanbranchHttpHandler {
  const handler = createMcpHandler(
    ({ authInfo, requestInfo }) => {
      if (authInfo === undefined || requestInfo === undefined) {
        throw new Error("MCP requests must come through KanbranchHttpHandler.fetch.");
      }
      const apiUrl = new URL(requestInfo.url).origin;
      return createKanbranchServer(connectApi({ apiUrl, token: authInfo.token }, send));
    },
    { onerror: onError },
  );
  return {
    fetch: (request, agent) =>
      handler.fetch(request, {
        authInfo: { token: agent.token, clientId: agent.agentId, scopes: [] },
      }),
    close: () => handler.close(),
  };
}
