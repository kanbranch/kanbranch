import { type ApiClient, unwrap } from "@kanbranch/api-client";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { waitForChange } from "./board-changes";
import { type CardRefs, cardRefInput } from "./card-refs";
import { fetchBoard, fetchCardView, jsonResult } from "./results";
import {
  boardList,
  boardListSchema,
  boardView,
  boardViewSchema,
  cardViewSchema,
  foundCards,
  foundCardsSchema,
  readyCards,
  readyCardsSchema,
} from "./views";

/** These tools only read, always see the same data for the same call, and stay within KanBranch. */
const READ_ONLY = { readOnlyHint: true, idempotentHint: true, openWorldHint: false } as const;

const boardInput = z.object({ boardId: z.uuid().describe("A board id, from list_boards.") });

/** Some clients give up on a tool call after a minute. */
const DEFAULT_WAIT_SECONDS = 50;

/** Tools that look at workspaces, boards and cards without changing them. */
export function registerReadTools(server: McpServer, api: ApiClient, cards: CardRefs): void {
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
        "Get a board column by column: each card with whether it is locked, what it waits on, the cards it requires and the start of its description, or all of it with fullDescriptions.",
      inputSchema: boardInput.extend({
        fullDescriptions: z
          .boolean()
          .optional()
          .describe("Give every card's whole description instead of its start. Off by default."),
      }),
      outputSchema: boardViewSchema,
      annotations: READ_ONLY,
    },
    async ({ boardId, fullDescriptions }) =>
      jsonResult(boardView(await fetchBoard(api, boardId), fullDescriptions)),
  );

  server.registerTool(
    "list_ready_cards",
    {
      title: "List ready cards",
      description:
        "List a board's cards that are unlocked and not done: those in progress and those that can start now, best first (highest priority for the least complexity), then unrated ones in board order.",
      inputSchema: boardInput,
      outputSchema: readyCardsSchema,
      annotations: READ_ONLY,
    },
    async ({ boardId }) => jsonResult(readyCards(await fetchBoard(api, boardId))),
  );

  server.registerTool(
    "find_cards",
    {
      title: "Find cards",
      description:
        "Find cards across your workspace's boards by words in their title or description, whatever their case: each card found has every word. Gives each card's number, board and column, and the passage where the words show. Cheaper than reading whole boards to find a card.",
      inputSchema: z.object({
        words: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .describe('The words to look for, separated by spaces, e.g. "login error".'),
        limit: z.int().min(1).max(50).optional().describe("The most cards to give. 20 by default."),
      }),
      outputSchema: foundCardsSchema,
      annotations: READ_ONLY,
    },
    async ({ words, limit = 20 }) => {
      const workspaceId = await cards.workspaceId();
      // One more than shown, to tell whether there are more.
      const { items } = await unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}/cards", {
          params: { path: { workspaceId }, query: { q: words, limit: limit + 1 } },
        }),
      );
      return jsonResult(foundCards(items, words, limit));
    },
  );

  server.registerTool(
    "wait_for_change",
    {
      title: "Wait for a board change",
      description: `Wait until someone changes a board, then get_board shows what changed: cheaper than reading it again and again. Give since to count changes made after your last get_board too. Answers changed: false when the wait runs out, after ${DEFAULT_WAIT_SECONDS} seconds unless told otherwise.`,
      inputSchema: boardInput.extend({
        // A refinement, not z.iso.datetime(), whose pattern would make the tool list 700 bytes longer.
        since: z
          .string()
          .refine((time) => !Number.isNaN(Date.parse(time)), "Give get_board's lastActivityAt.")
          .optional()
          .describe("The board's lastActivityAt, from get_board."),
        seconds: z.int().min(1).max(240).optional().describe("How long to wait at most."),
      }),
      outputSchema: z.object({ changed: z.boolean() }),
      annotations: READ_ONLY,
    },
    async ({ boardId, since, seconds = DEFAULT_WAIT_SECONDS }, context) => {
      const changed = await waitForChange(api, boardId, {
        since,
        timeoutMs: seconds * 1_000,
        signal: context.mcpReq.signal,
      });
      return jsonResult({ changed });
    },
  );

  server.registerTool(
    "get_card",
    {
      title: "Get a card",
      description:
        "Get one card in full: description, column, unlock rule, what it waits on, its prerequisites and the cards that require it.",
      inputSchema: z.object({ cardId: cardRefInput("The card.") }),
      outputSchema: cardViewSchema,
      annotations: READ_ONLY,
    },
    async ({ cardId }) => jsonResult(await fetchCardView(api, await cards.idOf(cardId))),
  );
}
