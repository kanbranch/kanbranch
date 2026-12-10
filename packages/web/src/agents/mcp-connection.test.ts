import { describe, expect, it } from "vitest";
import { mcpConnection, mcpUrl } from "./mcp-connection";

describe("mcpConnection", () => {
  it("gives the MCP address, a Claude Code command and a JSON configuration with the token", () => {
    const connection = mcpConnection("https://kanbranch.example.com", "kb_secret");

    expect(connection.url).toBe("https://kanbranch.example.com/api/mcp");
    expect(connection.claudeCommand).toBe(
      'claude mcp add --transport http kanbranch https://kanbranch.example.com/api/mcp --header "Authorization: Bearer kb_secret"',
    );
    expect(JSON.parse(connection.jsonConfig)).toEqual({
      mcpServers: {
        kanbranch: {
          type: "http",
          url: "https://kanbranch.example.com/api/mcp",
          headers: { Authorization: "Bearer kb_secret" },
        },
      },
    });
  });

  it("puts the address on the origin people open KanBranch at", () => {
    expect(mcpUrl("http://127.0.0.1:5173")).toBe("http://127.0.0.1:5173/api/mcp");
  });
});
