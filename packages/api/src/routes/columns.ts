import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { positionBefore } from "../positions";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, ProblemError, problemContent } from "../problem";
import {
  beforeIdSchema,
  categorySchema,
  columnSchema,
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  jsonBody,
  jsonResponse,
  nameSchema,
  toColumn,
} from "../schemas";
import { findBoard } from "../store/boards";
import {
  countCardsInColumn,
  deleteColumn,
  findColumn,
  insertColumn,
  listColumnPositions,
  updateColumn,
} from "../store/columns";

const tags = ["Columns"];
const boardParams = z.object({ boardId: z.uuid() });
const columnParams = z.object({ columnId: z.uuid() });
const BEFORE_ID_MESSAGE = "Must be another column on the same board.";

const createColumnRoute = createRoute({
  method: "post",
  path: "/boards/{boardId}/columns",
  tags,
  summary: "Add a column to a board",
  request: {
    params: boardParams,
    body: jsonBody(
      z.strictObject({ name: nameSchema, category: categorySchema, beforeId: beforeIdSchema }),
    ),
  },
  responses: {
    201: jsonResponse("The new column.", columnSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such board."),
  },
});

const updateColumnRoute = createRoute({
  method: "patch",
  path: "/columns/{columnId}",
  tags,
  summary: "Rename a column or change its category",
  request: {
    params: columnParams,
    body: jsonBody(
      z
        .strictObject({ name: nameSchema.optional(), category: categorySchema.optional() })
        .refine(hasAnyField, EMPTY_PATCH_MESSAGE),
    ),
  },
  responses: {
    200: jsonResponse("The updated column.", columnSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such column."),
  },
});

const moveColumnRoute = createRoute({
  method: "post",
  path: "/columns/{columnId}/move",
  tags,
  summary: "Move a column to another place on its board",
  request: {
    params: columnParams,
    body: jsonBody(z.strictObject({ beforeId: beforeIdSchema })),
  },
  responses: {
    200: jsonResponse("The moved column.", columnSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such column."),
    409: problemContent("Another change moved columns at the same moment; retry."),
  },
});

const deleteColumnRoute = createRoute({
  method: "delete",
  path: "/columns/{columnId}",
  tags,
  summary: "Delete an empty column",
  request: { params: columnParams },
  responses: {
    204: { description: "The column is gone." },
    404: problemContent("No such column."),
    409: problemContent("The column still holds cards."),
  },
});

export function columnRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(createColumnRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      const { name, category, beforeId } = c.req.valid("json");
      const board = await findBoard(db, boardId, principalOf(c).userId);
      if (board === undefined) {
        throw notFound("Board", boardId);
      }
      const position = positionBefore(await listColumnPositions(db, boardId), beforeId);
      if (position === undefined) {
        throw invalidField("beforeId", BEFORE_ID_MESSAGE);
      }
      const column = await insertColumn(db, {
        workspaceId: board.workspaceId,
        boardId,
        name,
        category,
        position,
      });
      return c.json(toColumn(column), 201);
    })
    .openapi(updateColumnRoute, async (c) => {
      const { columnId } = c.req.valid("param");
      if ((await findColumn(db, columnId, principalOf(c).userId)) === undefined) {
        throw notFound("Column", columnId);
      }
      const column = await updateColumn(db, columnId, c.req.valid("json"));
      if (column === undefined) {
        throw notFound("Column", columnId);
      }
      return c.json(toColumn(column), 200);
    })
    .openapi(moveColumnRoute, async (c) => {
      const { columnId } = c.req.valid("param");
      const { beforeId } = c.req.valid("json");
      const column = await findColumn(db, columnId, principalOf(c).userId);
      if (column === undefined) {
        throw notFound("Column", columnId);
      }
      const siblings = await listColumnPositions(db, column.boardId);
      const position = positionBefore(
        siblings.filter((sibling) => sibling.id !== columnId),
        beforeId,
      );
      if (position === undefined) {
        throw invalidField("beforeId", BEFORE_ID_MESSAGE);
      }
      const moved = await updateColumn(db, columnId, { position });
      if (moved === undefined) {
        throw notFound("Column", columnId);
      }
      return c.json(toColumn(moved), 200);
    })
    .openapi(deleteColumnRoute, async (c) => {
      const { columnId } = c.req.valid("param");
      if ((await findColumn(db, columnId, principalOf(c).userId)) === undefined) {
        throw notFound("Column", columnId);
      }
      const cardCount = await countCardsInColumn(db, columnId);
      if (cardCount > 0) {
        throw new ProblemError(
          409,
          `Column ${columnId} still holds ${cardCount} card(s). Move or delete them first.`,
        );
      }
      await deleteColumn(db, columnId);
      return c.body(null, 204);
    });
}
