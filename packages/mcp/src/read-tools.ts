import { type ApiClient, unwrap } from "@kanbranch/api-client";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { waitForChange } from "./board-changes";
import { type CardRefs, cardRefInput } from "./card-refs";
import { boardHistory, boardHistorySchema } from "./history-view";
import { listed } from "./listed-schema";
import { fetchBoard, fetchBoardOfCard, jsonResult } from "./results";
import { tagNamed, workspaceTags } from "./tag-names";
import {
  boardList,
  boardListSchema,
  boardView,
  boardViewSchema,
  cardDetail,
  cardDetailSchema,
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
      outputSchema: listed(boardListSchema),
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
      inputSchema: listed(
        boardInput.extend({
          fullDescriptions: z
            .boolean()
            .optional()
            .describe("Give every card's whole description instead of its start. Off by default."),
        }),
      ),
      outputSchema: listed(boardViewSchema),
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
      inputSchema: listed(boardInput),
      outputSchema: listed(readyCardsSchema),
      annotations: READ_ONLY,
    },
    async ({ boardId }) => jsonResult(readyCards(await fetchBoard(api, boardId))),
  );

  server.registerTool(
    "find_cards",
    {
      title: "Find cards",
      description:
        "Find cards across your workspace's boards by words in their title or description, whatever their case, by tags, or both: each card found has every word and tag. Gives each card's number, board and column, and the passage where the words show. Cheaper than reading whole boards to find a card.",
      inputSchema: listed(
        z
          .object({
            words: z
              .string()
              .trim()
              .max(200)
              .optional()
              .describe('The words to look for, separated by spaces, e.g. "login error".'),
            tags: z.array(z.string()).max(20).optional().describe("Tags, by name."),
            limit: z
              .int()
              .min(1)
              .max(50)
              .optional()
              .describe("The most cards to give. 20 by default."),
          })
          .refine(
            ({ words = "", tags = [] }) => words !== "" || tags.length > 0,
            "Give words, tags or both.",
          ),
      ),
      outputSchema: listed(foundCardsSchema),
      annotations: READ_ONLY,
    },
    async ({ words = "", tags = [], limit = 20 }) => {
      const workspaceId = await cards.workspaceId();
      const known = tags.length === 0 ? [] : await workspaceTags(api, workspaceId);
      const tagIds = tags.map((name) => tagNamed(known, name).id);
      // One more than shown, to tell whether there are more.
      const { items } = await unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}/cards", {
          params: {
            path: { workspaceId },
            query: { q: words, limit: limit + 1, ...(tagIds.length > 0 && { tagId: tagIds }) },
          },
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
      inputSchema: listed(
        boardInput.extend({
          // A refinement, not z.iso.datetime(), whose pattern would make the tool list 700 bytes longer.
          since: z
            .string()
            .refine((time) => !Number.isNaN(Date.parse(time)), "Give get_board's lastActivityAt.")
            .optional()
            .describe("The board's lastActivityAt, from get_board."),
          seconds: z.int().min(1).max(240).optional().describe("How long to wait at most."),
        }),
      ),
      outputSchema: listed(z.object({ changed: z.boolean() })),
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
    "get_board_history",
    {
      title: "Get a board's history",
      description:
        "List a board's changes, newest first, with who made each: cards added, edited, moved, deleted and restored, columns, settings and levels. Reordering is left out. Shows what others did since you last looked.",
      inputSchema: listed(
        boardInput.extend({
          before: z.uuid().optional().describe("Only changes older than this one, by id."),
          limit: z.int().min(1).max(50).optional().describe("The most to give. 20 by default."),
        }),
      ),
      outputSchema: listed(boardHistorySchema),
      annotations: READ_ONLY,
    },
    async ({ boardId, before, limit = 20 }) => {
      // One more than shown, to tell whether there are more.
      const { items } = await unwrap(
        api.GET("/api/v1/boards/{boardId}/history", {
          params: {
            path: { boardId },
            query: { limit: limit + 1, ...(before !== undefined && { before }) },
          },
        }),
      );
      return jsonResult(boardHistory(items, limit));
    },
  );

  server.registerTool(
    "get_card",
    {
      title: "Get a card",
      description:
        "Get one card in full: description, column, unlock rule, what it waits on, its prerequisites, the cards that require it, and who added it and last changed it.",
      inputSchema: listed(z.object({ cardId: cardRefInput("The card.") })),
      outputSchema: listed(cardDetailSchema),
      annotations: READ_ONLY,
    },
    async ({ cardId: ref }) => {
      const cardId = await cards.idOf(ref);
      return jsonResult(cardDetail(await fetchBoardOfCard(api, cardId), cardId));
    },
  );
}
