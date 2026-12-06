import type { Workspace } from "@kanbranch/api-client";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it } from "vitest";
import { connectApi } from "./api";
import { fixtureBoard, IDS } from "./fixture";
import { createKanbranchServer } from "./server";

const API_URL = "http://kanbranch.test";
const TOKEN = "kb_test-token";

const workspace: Workspace = {
  id: IDS.workspace,
  name: "Acme",
  role: "member",
  createdAt: "2026-12-06T00:00:00.000Z",
  updatedAt: "2026-12-06T00:00:00.000Z",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json" },
  });
}

/** Answers like the API would for the fixture board, and records what was asked. */
function fakeApi(requests: Request[]) {
  const board = fixtureBoard();
  const routes: Record<string, () => Response> = {
    "/api/v1/workspaces": () => json({ items: [workspace] }),
    [`/api/v1/workspaces/${IDS.workspace}/boards`]: () =>
      json({
        items: [{ ...board, columns: undefined, cards: undefined, dependencies: undefined }],
      }),
    [`/api/v1/boards/${IDS.board}`]: () => json(board),
    [`/api/v1/cards/${IDS.beta}`]: () => json(board.cards.find((card) => card.id === IDS.beta)),
  };
  return async (request: Request): Promise<Response> => {
    requests.push(request);
    const route = routes[new URL(request.url).pathname];
    return route === undefined
      ? json(
          { type: "about:blank", title: "Not Found", status: 404, detail: "Board does not exist." },
          404,
        )
      : route();
  };
}

describe("KanBranch MCP server", () => {
  const clients: Client[] = [];

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  async function connect(send: (request: Request) => Promise<Response>): Promise<Client> {
    const server = createKanbranchServer(connectApi({ apiUrl: API_URL, token: TOKEN }, send));
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(clientTransport);
    clients.push(client);
    return client;
  }

  it("lists read-only tools with output schemas", async () => {
    const client = await connect(fakeApi([]));

    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name)).toEqual([
      "list_boards",
      "get_board",
      "list_ready_cards",
      "get_card",
    ]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(true);
      expect(tool.outputSchema, tool.name).toBeDefined();
    }
    expect(JSON.stringify(tools).length).toBeLessThan(20_000);
  });

  it("lists boards by workspace, calling the API with the agent's token", async () => {
    const requests: Request[] = [];
    const client = await connect(fakeApi(requests));

    const result = await client.callTool({ name: "list_boards", arguments: {} });

    expect(result.structuredContent).toEqual({
      workspaces: [
        {
          id: IDS.workspace,
          name: "Acme",
          role: "member",
          boards: [{ id: IDS.board, name: "Launch plan" }],
        },
      ],
    });
    expect(requests.map((request) => request.headers.get("Authorization"))).toEqual([
      `Bearer ${TOKEN}`,
      `Bearer ${TOKEN}`,
    ]);
  });

  it("answers with JSON text the model can read, besides structured content", async () => {
    const client = await connect(fakeApi([]));

    const result = await client.callTool({
      name: "list_ready_cards",
      arguments: { boardId: IDS.board },
    });

    expect(result.content).toEqual([
      { type: "text", text: JSON.stringify(result.structuredContent) },
    ]);
    expect(result.structuredContent).toMatchObject({
      inProgress: [{ title: "Build the API" }],
      canStart: [{ title: "Write the docs" }],
    });
  });

  it("explains a card through its board", async () => {
    const client = await connect(fakeApi([]));

    const result = await client.callTool({ name: "get_card", arguments: { cardId: IDS.beta } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      title: "Beta",
      waitingOn: "Build the API or Write the docs",
      unlockCondition: { type: "any" },
    });
  });

  it("reports API problems and unreachable servers as tool errors", async () => {
    const missing = await (await connect(fakeApi([]))).callTool({
      name: "get_board",
      arguments: { boardId: "01900000-0000-7000-8000-0000000000ff" },
    });
    expect(missing).toMatchObject({
      isError: true,
      content: [{ type: "text", text: "Board does not exist." }],
    });

    const offline = await connect(() => Promise.reject(new TypeError("fetch failed")));
    const unreachable = await offline.callTool({ name: "list_boards", arguments: {} });
    expect(unreachable).toMatchObject({
      isError: true,
      content: [{ type: "text", text: `Could not reach KanBranch at ${API_URL}: fetch failed` }],
    });
  });

  it("refuses ids that are not UUIDs before calling the API", async () => {
    const requests: Request[] = [];
    const client = await connect(fakeApi(requests));

    const result = await client.callTool({ name: "get_board", arguments: { boardId: "launch" } });

    expect(result.isError).toBe(true);
    expect(requests).toEqual([]);
  });
});
