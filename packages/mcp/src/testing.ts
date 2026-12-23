import type { BoardDetail, Card, Problem, Workspace } from "@kanbranch/api-client";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterEach } from "vitest";
import { connectApi } from "./api";
import { fixtureBoard, IDS } from "./fixture";
import { createKanbranchServer } from "./server";

// Test-only helpers: an MCP client connected to the server, over a fake API serving the
// fixture board.

export const API_URL = "http://kanbranch.test";
export const TOKEN = "kb_test-token";

type Send = (request: Request) => Promise<Response>;

/** What a tool asked the API, with the body parsed. */
export interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  /** Its query string, e.g. `?q=login`, or empty. */
  readonly query: string;
  readonly body: unknown;
  readonly authorization: string | null;
  readonly ifMatch: string | null;
}

/** Answers one route. `body` is the parsed request body, if any. */
export type Answer = (body: unknown) => Response;

/** The agent's only workspace, as the fake API lists it. */
export const fixtureWorkspace: Workspace = {
  id: IDS.workspace,
  name: "Acme",
  description: "Our **product** work. Tag bugs `bug`.",
  role: "member",
  createdAt: "2026-12-06T00:00:00.000Z",
  updatedAt: "2026-12-06T00:00:00.000Z",
  lastActivityAt: "2026-12-06T00:00:00.000Z",
  newBoardColumns: [],
};

/** A fake KanBranch API over the fixture board, recording every request. */
export interface FakeApi {
  /** The board it serves. Routes change it to show a write's effect. */
  readonly board: BoardDetail;
  readonly requests: RecordedRequest[];
  /** Answers `route`, e.g. `POST /api/v1/cards/{id}/move`, replacing any default. */
  readonly on: (route: string, answer: Answer) => FakeApi;
  readonly send: Send;
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

export function problem(fields: Omit<Problem, "type" | "title"> & { type?: string }): Response {
  return new Response(JSON.stringify({ type: "about:blank", title: "Error", ...fields }), {
    status: fields.status,
    headers: { "Content-Type": "application/problem+json" },
  });
}

/**
 * A fake API answering reads of the fixture board: workspaces, boards, the board, each of its
 * cards and its workspace's tags. Other routes answer 404 until a test adds them with `on`.
 */
export function fakeApi(): FakeApi {
  const board = fixtureBoard();
  const requests: RecordedRequest[] = [];
  const routes = new Map<string, Answer>([
    ["GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace] })],
    [
      `GET /api/v1/workspaces/${IDS.workspace}/boards`,
      () =>
        json({
          items: [{ ...board, columns: undefined, cards: undefined, dependencies: undefined }],
        }),
    ],
    [`GET /api/v1/boards/${IDS.board}`, () => json(board)],
    [`GET /api/v1/workspaces/${IDS.workspace}/tags`, () => json({ items: board.tags })],
  ]);
  for (const card of board.cards) {
    routes.set(`GET /api/v1/cards/${card.id}`, () => json(cardOf(board, card.id)));
    routes.set(`GET /api/v1/workspaces/${IDS.workspace}/cards/${card.number}`, () =>
      json(cardOf(board, card.id)),
    );
  }

  const fake: FakeApi = {
    board,
    requests,
    on(route, answer) {
      routes.set(route, answer);
      return fake;
    },
    async send(request) {
      const { pathname: path, search: query } = new URL(request.url);
      const text = await request.text();
      const body: unknown = text === "" ? undefined : JSON.parse(text);
      requests.push({
        method: request.method,
        path,
        query,
        body,
        authorization: request.headers.get("Authorization"),
        ifMatch: request.headers.get("If-Match"),
      });
      const answer = routes.get(`${request.method} ${path}`);
      return answer === undefined
        ? problem({ status: 404, detail: `No fake route for ${request.method} ${path}.` })
        : answer(body);
    },
  };
  return fake;
}

/** The card with `cardId` on `board`. Throws if there is none, which is a broken test. */
export function cardOf(board: BoardDetail, cardId: string): Card {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (card === undefined) {
    throw new Error(`The test board has no card ${cardId}.`);
  }
  return card;
}

/**
 * Connects MCP clients to servers calling the API through `send`. Call it in a `describe`;
 * the clients close after each test.
 */
export function useMcpClients(): (send: Send) => Promise<Client> {
  const clients: Client[] = [];

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  return async (send) => {
    const server = createKanbranchServer(connectApi({ apiUrl: API_URL, token: TOKEN }, send));
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(clientTransport);
    clients.push(client);
    return client;
  };
}
