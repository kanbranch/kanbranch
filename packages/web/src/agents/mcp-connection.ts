/** Where the API serves MCP over HTTP (its `MCP_PATH`). */
const MCP_PATH = "/api/mcp";

/** The name agents list the server under. */
const SERVER_NAME = "kanbranch";

/** How an agent connects to KanBranch's MCP server, ready to paste. */
export interface McpConnection {
  readonly url: string;
  /** Adds the server to Claude Code, on one line so every shell takes it. */
  readonly claudeCommand: string;
  /** The `mcpServers` configuration other clients read. */
  readonly jsonConfig: string;
}

/** The MCP server's address on KanBranch at `origin`. */
export function mcpUrl(origin: string): string {
  return `${origin}${MCP_PATH}`;
}

/**
 * How an agent sending `secret` connects to KanBranch at `origin`, the address people open it
 * at, which serves the MCP server too.
 */
export function mcpConnection(origin: string, secret: string): McpConnection {
  const url = mcpUrl(origin);
  const authorization = `Bearer ${secret}`;
  const config = {
    mcpServers: { [SERVER_NAME]: { type: "http", url, headers: { Authorization: authorization } } },
  };
  return {
    url,
    claudeCommand: `claude mcp add --transport http ${SERVER_NAME} ${url} --header "Authorization: ${authorization}"`,
    jsonConfig: JSON.stringify(config, null, 2),
  };
}
