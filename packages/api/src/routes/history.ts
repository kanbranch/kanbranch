import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, notFound, problemContent } from "../problem";
import { historyEntrySchema, jsonResponse, listOf, toHistoryEntry } from "../schemas";
import { findBoard } from "../store/boards";
import { listHistory } from "../store/history";

const listHistoryRoute = createRoute({
  method: "get",
  path: "/boards/{boardId}/history",
  tags: ["History"],
  summary: "List a board's history",
  description:
    "The changes made to the board, newest first, each with who made it: cards added, edited, moved to another column and deleted, and columns, settings and levels changed. Reordering is left out. Pass the last entry's id as `before` for the page after.",
  request: {
    params: z.object({ boardId: z.uuid() }),
    query: z.object({
      before: z.uuid().optional().openapi({
        description: "Only entries older than this one.",
      }),
      limit: z.coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .default(50)
        .openapi({ type: "integer", minimum: 1, maximum: 100, default: 50 }),
    }),
  },
  responses: {
    200: jsonResponse("The entries, at most `limit` of them.", listOf(historyEntrySchema)),
    400: problemContent("The query is invalid."),
    404: problemContent("No such board."),
  },
});

export function historyRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  return createRouter().openapi(listHistoryRoute, async (c) => {
    const { boardId } = c.req.valid("param");
    if ((await findBoard(db, boardId, principalOf(c).userId)) === undefined) {
      throw notFound("Board", boardId);
    }
    const rows = await listHistory(db, boardId, c.req.valid("query"));
    return c.json({ items: rows.map(toHistoryEntry) }, 200);
  });
}
