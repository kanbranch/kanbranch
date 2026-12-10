import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, onTestFinished } from "vitest";
import { createKanbranchHttpHandler } from "./http";
import { API_URL, fakeApi } from "./testing";

const AGENT = { agentId: "01900000-0000-7000-8000-0000000000a1", token: "kb_http-agent-token" };

describe("createKanbranchHttpHandler", () => {
  it("answers MCP over HTTP with tools that call the API as the agent, at the request's origin", async () => {
    const api = fakeApi();
    const origins = new Set<string>();
    const errors: Error[] = [];
    const handler = createKanbranchHttpHandler(
      (request) => {
        origins.add(new URL(request.url).origin);
        return api.send(request);
      },
      (error) => errors.push(error),
    );
    const transport = new StreamableHTTPClientTransport(new URL(`${API_URL}/api/mcp`), {
      fetch: (url, init) => handler.fetch(new Request(url, init), AGENT),
    });
    const client = new Client({ name: "test", version: "0.0.0" });
    onTestFinished(async () => {
      await client.close();
      await handler.close();
    });
    await client.connect(transport);

    const result = await client.callTool({ name: "list_boards", arguments: {} });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      workspaces: [{ name: "Acme", boards: [{ name: "Launch plan" }] }],
    });
    expect(api.requests.map((request) => request.authorization)).toEqual(
      api.requests.map(() => `Bearer ${AGENT.token}`),
    );
    expect(api.requests.length).toBeGreaterThan(0);
    expect([...origins]).toEqual([API_URL]);
    expect(errors).toEqual([]);
  });
});
