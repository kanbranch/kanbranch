import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { judgeMove } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { changesAnything, valueChange, withoutUnchanged } from "../history";
import { assertRoomFor, DEFAULT_LIMITS, type Limits } from "../limits";
import { lockedAfterRecategorizing } from "../locks";
import { positionAgain, positionBefore } from "../positions";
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
  updatedColumnSchema,
  type Warning,
} from "../schemas";
import { findBoard, loadBoardContents, lockBoard } from "../store/boards";
import {
  countCardsInColumn,
  deleteColumn,
  findColumn,
  insertColumn,
  listColumnPositions,
  updateColumn,
} from "../store/columns";
import { findDeletedPart, forgetDeletedPart, saveDeletedPart } from "../store/deleted-parts";
import { recordChange } from "../store/history";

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
    409: problemContent(
      `The board has ${DEFAULT_LIMITS.columns} columns, the most it may unless the server sets another limit.`,
    ),
  },
});

const updateColumnRoute = createRoute({
  method: "patch",
  path: "/columns/{columnId}",
  tags,
  summary: "Rename a column or change its category",
  description:
    "A later category moves the column's cards forward, so it follows the board's lock policy for the cards still locked once it changes: `block` refuses it, `warn` makes it with a `movedWhileLocked` warning. Cards that wait only on cards in the same column are not locked once it changes to `done`.",
  request: {
    params: columnParams,
    body: jsonBody(
      z
        .strictObject({ name: nameSchema.optional(), category: categorySchema.optional() })
        .refine(hasAnyField, EMPTY_PATCH_MESSAGE),
    ),
  },
  responses: {
    200: jsonResponse("The updated column.", updatedColumnSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such column."),
    409: problemContent(
      "The board blocks moving the column's locked cards forward (type `/problems/card-locked`, with their ids in `lockedCards`).",
    ),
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
  description:
    "Its board keeps it for 30 days, or as long as the server is set to, for `POST /columns/{columnId}/restore`.",
  request: { params: columnParams },
  responses: {
    204: { description: "The column is gone." },
    404: problemContent("No such column."),
    409: problemContent("The column still holds cards."),
  },
});

const restoreColumnRoute = createRoute({
  method: "post",
  path: "/columns/{columnId}/restore",
  tags,
  summary: "Restore a deleted column",
  description:
    "Puts it back on its board, empty, with its id, name, category and place. Cards deleted from it go back to it when restored after it.",
  request: { params: columnParams },
  responses: {
    201: jsonResponse("The restored column.", columnSchema),
    404: problemContent("No such deleted column, or it was restored already."),
  },
});

export function columnRoutes({
  db,
  limits,
}: {
  db: Database;
  limits: Limits;
}): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(createColumnRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      const { name, category, beforeId } = c.req.valid("json");
      const { userId } = principalOf(c);
      const board = await findBoard(db, boardId, userId);
      if (board === undefined) {
        throw notFound("Board", boardId);
      }
      const others = await listColumnPositions(db, boardId);
      assertRoomFor(limits, "columns", others.length);
      const position = positionBefore(others, beforeId);
      if (position === undefined) {
        throw invalidField("beforeId", BEFORE_ID_MESSAGE);
      }
      const column = await db.transaction(async (tx) => {
        const inserted = await insertColumn(tx, {
          workspaceId: board.workspaceId,
          boardId,
          name,
          category,
          position,
        });
        await recordChange(tx, board, userId, { kind: "columnAdded", column: name, category });
        return inserted;
      });
      return c.json(toColumn(column), 201);
    })
    .openapi(updateColumnRoute, async (c) => {
      const { columnId } = c.req.valid("param");
      const changes = c.req.valid("json");
      const response = await db.transaction(async (tx) => {
        const found = await findColumn(tx, columnId, principalOf(c).userId);
        if (found === undefined) {
          throw notFound("Column", columnId);
        }
        const board = await lockBoard(tx, found.boardId);
        const contents = await loadBoardContents(tx, found.boardId, principalOf(c).userId);
        // Read the column again under the lock: a concurrent change may have recategorized it.
        const column = contents.columns.find((candidate) => candidate.id === columnId);
        if (board === undefined || column === undefined) {
          throw notFound("Column", columnId);
        }

        const category = changes.category ?? column.category;
        const lockedCards = lockedAfterRecategorizing(contents, columnId, category);
        const verdict = judgeMove(
          { locked: lockedCards.length > 0, from: column.category, to: category },
          board.lockPolicy,
        );
        if (verdict === "blocked") {
          throw new ProblemError(
            409,
            `${lockedCardsText(lockedCards)}, and this board blocks moving locked cards forward.`,
            { kind: "cardLocked", lockedCards },
          );
        }

        const updated = await updateColumn(tx, columnId, changes);
        if (updated === undefined) {
          throw notFound("Column", columnId);
        }
        const edits = withoutUnchanged({
          name: valueChange(column.name, updated.name),
          category: valueChange(column.category, updated.category),
        });
        if (changesAnything(edits)) {
          await recordChange(tx, board, principalOf(c).userId, {
            kind: "columnEdited",
            column: updated.name,
            ...edits,
          });
        }
        const warnings: Warning[] =
          verdict === "warned"
            ? [
                {
                  code: "movedWhileLocked",
                  message: `${lockedCardsText(lockedCards)}; the column moved them forward anyway because this board only warns.`,
                },
              ]
            : [];
        return { ...toColumn(updated), warnings };
      });
      return c.json(response, 200);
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
      const { userId } = principalOf(c);
      await db.transaction(async (tx) => {
        const column = await findColumn(tx, columnId, userId);
        if (column === undefined) {
          throw notFound("Column", columnId);
        }
        const cardCount = await countCardsInColumn(tx, columnId);
        if (cardCount > 0) {
          throw new ProblemError(
            409,
            `Column ${columnId} still holds ${cardCount} card(s). Move or delete them first.`,
          );
        }
        if (await deleteColumn(tx, columnId)) {
          const { name, category, position } = column;
          await saveDeletedPart(tx, column, { kind: "column", name, category, position });
          await recordChange(tx, { id: column.boardId, workspaceId: column.workspaceId }, userId, {
            kind: "columnDeleted",
            column: column.name,
          });
        }
      });
      return c.body(null, 204);
    })
    .openapi(restoreColumnRoute, async (c) => {
      const { columnId } = c.req.valid("param");
      const { userId } = principalOf(c);
      const column = await db.transaction(async (tx) => {
        const deleted = await findDeletedPart(tx, "column", columnId, userId);
        const board = deleted && (await lockBoard(tx, deleted.boardId));
        // Another request may have restored it while this one waited for the board.
        if (
          deleted === undefined ||
          board === undefined ||
          !(await forgetDeletedPart(tx, columnId))
        ) {
          throw notFound("Deleted column", columnId);
        }
        const { name, category, position } = deleted.contents;
        const others = await listColumnPositions(tx, board.id);
        assertRoomFor(limits, "columns", others.length);
        const restored = await insertColumn(tx, {
          id: columnId,
          workspaceId: board.workspaceId,
          boardId: board.id,
          name,
          category,
          position: positionAgain(others, position),
        });
        await recordChange(tx, board, userId, { kind: "columnRestored", column: name });
        return restored;
      });
      return c.json(toColumn(column), 201);
    });
}

/** Says which cards are locked, to start a sentence. */
function lockedCardsText(cardIds: readonly string[]): string {
  return cardIds.length === 1
    ? `Card ${cardIds[0]} is locked until its unlock rule is met`
    : `Cards ${cardIds.join(", ")} are locked until their unlock rules are met`;
}
