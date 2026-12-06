import { type ApiClient, unwrap } from "@kanbranch/api-client";
import { type CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  boardList,
  boardListSchema,
  boardView,
  boardViewSchema,
  cardView,
  cardViewSchema,
  readyCards,
  readyCardsSchema,
} from "./views";

const INSTRUCTIONS = `KanBranch is a kanban whose cards form a dependency graph, like a game's progression tree.
A card can require other cards (its prerequisites). It is locked until its unlock rule is met: by default every prerequisite done, or a custom rule such as "any of" or "at least 2 of" them.
Columns are named freely, but each has a category: not_started, active or done. Rules and locks only look at categories.
Start with list_boards, then get_board for the whole board or list_ready_cards for what can be worked on now. get_card explains one card in full.`;

/** These tools only read, always see the same data for the same call, and stay within KanBranch. */
const READ_ONLY = { readOnlyHint: true, idempotentHint: true, openWorldHint: false } as const;

const boardInput = z.object({ boardId: z.uuid().describe("A board id, from list_boards.") });

/**
 * The KanBranch MCP server: tools that call the API as the agent `api` authenticates as, so
 * they see and may do exactly what the agent's role allows.
 */
export function createKanbranchServer(api: ApiClient): McpServer {
  const server = new McpServer(
    { name: "kanbranch", title: "KanBranch", version: "0.0.0" },
    { instructions: INSTRUCTIONS },
  );

  server.registerTool(
    "list_boards",
    {
      title: "List boards",
      description: "List the workspaces you can use, with your role and their boards.",
      outputSchema: boardListSchema,
      annotations: READ_ONLY,
    },
    async () => {
      const { items: workspaces } = await unwrap(api.GET("/api/v1/workspaces"));
      const withBoards = await Promise.all(
        workspaces.map(async (workspace) => {
          const { items: boards } = await unwrap(
            api.GET("/api/v1/workspaces/{workspaceId}/boards", {
              params: { path: { workspaceId: workspace.id } },
            }),
          );
          return { workspace, boards };
        }),
      );
      return jsonResult(boardList(withBoards));
    },
  );

  server.registerTool(
    "get_board",
    {
      title: "Get a board",
      description:
        "Get a board column by column: each card with whether it is locked, what it waits on, and the cards it requires.",
      inputSchema: boardInput,
      outputSchema: boardViewSchema,
      annotations: READ_ONLY,
    },
    async ({ boardId }) => jsonResult(boardView(await fetchBoard(api, boardId))),
  );

  server.registerTool(
    "list_ready_cards",
    {
      title: "List ready cards",
      description:
        "List a board's cards that are unlocked and not done: those in progress and those that can start now.",
      inputSchema: boardInput,
      outputSchema: readyCardsSchema,
      annotations: READ_ONLY,
    },
    async ({ boardId }) => jsonResult(readyCards(await fetchBoard(api, boardId))),
  );

  server.registerTool(
    "get_card",
    {
      title: "Get a card",
      description:
        "Get one card in full: description, column, unlock rule, what it waits on, its prerequisites and the cards that require it.",
      inputSchema: z.object({ cardId: z.uuid().describe("A card id, from get_board.") }),
      outputSchema: cardViewSchema,
      annotations: READ_ONLY,
    },
    async ({ cardId }) => {
      const card = await unwrap(
        api.GET("/api/v1/cards/{cardId}", { params: { path: { cardId } } }),
      );
      return jsonResult(cardView(await fetchBoard(api, card.boardId), cardId));
    },
  );

  return server;
}

function fetchBoard(api: ApiClient, boardId: string) {
  return unwrap(api.GET("/api/v1/boards/{boardId}", { params: { path: { boardId } } }));
}

/** A tool result carrying `value` both as structured content and as JSON text for the model. */
function jsonResult(value: Record<string, unknown>): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value };
}
