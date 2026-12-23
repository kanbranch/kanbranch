import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, vi } from "vitest";
import { MCP_PATH } from "./app";
import {
  addAgent,
  hasTestDatabase,
  seedBoard,
  seedCards,
  type TestSession,
  testEmail,
  useRollbackClient,
} from "./testing";

const ORIGIN = "http://127.0.0.1:3000";

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "0.0.0" },
  },
};

/** Connects an MCP client to the app's endpoint, sending `token`. */
async function connectAgent(session: TestSession, token: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(`${ORIGIN}${MCP_PATH}`), {
    fetch: (url, init) => session.fetch(new Request(url, init)),
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(transport);
  return client;
}

/** POSTs an MCP initialize request with `headers`, as a client would start. */
function initialize(session: TestSession, headers: Record<string, string>): Promise<Response> {
  return session.fetch(
    new Request(`${ORIGIN}${MCP_PATH}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...headers,
      },
      body: JSON.stringify(INITIALIZE),
    }),
  );
}

describe.skipIf(!hasTestDatabase)("MCP endpoint", () => {
  const withClient = useRollbackClient();

  it("serves an agent tools that act with its token, in its own workspace only", () =>
    withClient(async (ada, session) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(ada, "Launch");
      await seedBoard(ada, "Elsewhere");
      const agent = await addAgent(ada, workspaceId, "member");
      const client = await connectAgent(session, agent.secret);
      try {
        const boards = await client.callTool({ name: "list_boards", arguments: {} });
        const created = await client.callTool({
          name: "create_card",
          arguments: { boardId, columnId: columnIds[0], title: "Written by the agent" },
        });

        expect(boards.isError).toBeFalsy();
        expect(boards.structuredContent).toMatchObject({
          workspaces: [{ id: workspaceId, role: "member", boards: [{ id: boardId }] }],
        });
        expect(created.isError).toBeFalsy();
        const board = await ada.get<{ cards: { title: string }[] }>(`/boards/${boardId}`);
        expect(board.body.cards.map((card) => card.title)).toEqual(["Written by the agent"]);
      } finally {
        await client.close();
      }
    }));

  it("lets admin agents make boards", () =>
    withClient(async (ada, session) => {
      const { workspaceId } = await seedBoard(ada, "Launch");
      const agent = await addAgent(ada, workspaceId, "admin");
      const client = await connectAgent(session, agent.secret);
      try {
        const made = await client.callTool({
          name: "create_board",
          arguments: { name: "Next", lockPolicy: "warn" },
        });

        expect(made.structuredContent, JSON.stringify(made)).toMatchObject({
          name: "Next",
          lockPolicy: "warn",
          columns: [{ name: "To do" }, { name: "In progress" }, { name: "Done" }],
        });
        const boards = await ada.get<{ items: { name: string }[] }>(
          `/workspaces/${workspaceId}/boards`,
        );
        expect(boards.body.items.map(({ name }) => name).toSorted()).toEqual(["Launch", "Next"]);
      } finally {
        await client.close();
      }
    }));

  it("lets an agent restore a card someone deleted, by its number", () =>
    withClient(async (ada, session) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(ada, "Launch");
      const [plan = "", build = ""] = await seedCards(ada, boardId, columnIds[0], [
        "Plan",
        "Build",
      ]);
      await ada.put(`/cards/${build}/prerequisites/${plan}`);
      await ada.delete(`/cards/${build}`);
      await ada.delete(`/cards/${plan}`);
      const agent = await addAgent(ada, workspaceId, "member");
      const client = await connectAgent(session, agent.secret);
      try {
        const restored = await client.callTool({
          name: "restore_card",
          arguments: { cardId: "#2" },
        });

        expect(restored.structuredContent, JSON.stringify(restored)).toMatchObject({
          id: build,
          number: 2,
          column: { name: "To do" },
          prerequisites: [],
          notRestored: ["Cards it required that are gone: 1."],
        });
      } finally {
        await client.close();
      }
    }));

  it("lets an agent wait for a change to a board, then leaves its stream", () =>
    withClient(async (ada, session) => {
      const { workspaceId, boardId } = await seedBoard(ada, "Launch");
      const agent = await addAgent(ada, workspaceId, "member");
      const client = await connectAgent(session, agent.secret);
      try {
        const waiting = client.callTool({ name: "wait_for_change", arguments: { boardId } });
        await vi.waitFor(() => expect(session.events.boards.watcherCount(boardId)).toBe(1));
        session.events.boards.publish(boardId);

        expect((await waiting).structuredContent).toEqual({ changed: true });
        await vi.waitFor(() => expect(session.events.boards.watcherCount(boardId)).toBe(0));
      } finally {
        await client.close();
      }
    }));

  it("refuses requests without a valid agent token, session cookies included", () =>
    withClient(async (_ada, session) => {
      const signUp = await session.fetch(
        new Request(`${ORIGIN}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Cookie",
            email: testEmail("Cookie"),
            password: "correct horse battery staple",
          }),
        }),
      );
      const cookie = signUp.headers
        .getSetCookie()
        .map((setCookie) => setCookie.split(";", 1)[0])
        .join("; ");

      const answers = await Promise.all([
        initialize(session, {}),
        initialize(session, { Cookie: cookie }),
        initialize(session, { Authorization: "Bearer kb_not-a-real-token" }),
      ]);

      expect(signUp.status).toBe(200);
      expect(answers.map((answer) => answer.status)).toEqual([401, 401, 401]);
      expect(answers.map((answer) => answer.headers.get("Content-Type"))).toEqual(
        answers.map(() => "application/problem+json"),
      );
      expect(await answers[0]?.json()).toMatchObject({
        detail: "Send an agent's API token as `Authorization: Bearer <token>`.",
      });
    }));
});
