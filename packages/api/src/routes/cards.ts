import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { positionBefore } from "../positions";
import { createRouter, invalidField, notFound, problemContent } from "../problem";
import {
  beforeIdSchema,
  cardSchema,
  descriptionSchema,
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  jsonBody,
  jsonResponse,
  titleSchema,
  toCard,
} from "../schemas";
import { findBoard } from "../store/boards";
import { deleteCard, findCard, insertCard, listCardPositions, updateCard } from "../store/cards";
import { type ColumnRow, findColumn } from "../store/columns";

const tags = ["Cards"];
const boardParams = z.object({ boardId: z.uuid() });
const cardParams = z.object({ cardId: z.uuid() });
const BEFORE_ID_MESSAGE = "Must be another card in the target column.";

const createCardRoute = createRoute({
  method: "post",
  path: "/boards/{boardId}/cards",
  tags,
  summary: "Add a card to a column",
  request: {
    params: boardParams,
    body: jsonBody(
      z.strictObject({
        title: titleSchema,
        description: descriptionSchema.optional(),
        columnId: z.uuid(),
        beforeId: beforeIdSchema,
      }),
    ),
  },
  responses: {
    201: jsonResponse("The new card.", cardSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such board."),
  },
});

const getCardRoute = createRoute({
  method: "get",
  path: "/cards/{cardId}",
  tags,
  summary: "Get a card",
  request: { params: cardParams },
  responses: {
    200: jsonResponse("The card.", cardSchema),
    404: problemContent("No such card."),
  },
});

const updateCardRoute = createRoute({
  method: "patch",
  path: "/cards/{cardId}",
  tags,
  summary: "Edit a card's title or description",
  request: {
    params: cardParams,
    body: jsonBody(
      z
        .strictObject({ title: titleSchema.optional(), description: descriptionSchema.optional() })
        .refine(hasAnyField, EMPTY_PATCH_MESSAGE),
    ),
  },
  responses: {
    200: jsonResponse("The updated card.", cardSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such card."),
  },
});

const moveCardRoute = createRoute({
  method: "post",
  path: "/cards/{cardId}/move",
  tags,
  summary: "Move a card within its column or to another column",
  request: {
    params: cardParams,
    body: jsonBody(z.strictObject({ columnId: z.uuid(), beforeId: beforeIdSchema })),
  },
  responses: {
    200: jsonResponse("The moved card.", cardSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such card."),
    409: problemContent("Another change moved cards at the same moment; retry."),
  },
});

const deleteCardRoute = createRoute({
  method: "delete",
  path: "/cards/{cardId}",
  tags,
  summary: "Delete a card and its dependencies",
  request: { params: cardParams },
  responses: {
    204: { description: "The card is gone." },
    404: problemContent("No such card."),
  },
});

export function cardRoutes({ db }: { db: Database }): OpenAPIHono {
  /** The column a body names, if it is on `boardId`. */
  async function columnOnBoard(columnId: string, boardId: string): Promise<ColumnRow> {
    const column = await findColumn(db, columnId);
    if (column === undefined || column.boardId !== boardId) {
      throw invalidField("columnId", "Must be a column on the card's board.");
    }
    return column;
  }

  return createRouter()
    .openapi(createCardRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      const { title, description, columnId, beforeId } = c.req.valid("json");
      const board = await findBoard(db, boardId);
      if (board === undefined) {
        throw notFound("Board", boardId);
      }
      const column = await columnOnBoard(columnId, boardId);
      const position = positionBefore(await listCardPositions(db, column.id), beforeId);
      if (position === undefined) {
        throw invalidField("beforeId", BEFORE_ID_MESSAGE);
      }
      const card = await insertCard(db, {
        workspaceId: board.workspaceId,
        boardId,
        columnId: column.id,
        title,
        description,
        position,
      });
      return c.json(toCard(card), 201);
    })
    .openapi(getCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const card = await findCard(db, cardId);
      if (card === undefined) {
        throw notFound("Card", cardId);
      }
      return c.json(toCard(card), 200);
    })
    .openapi(updateCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const card = await updateCard(db, cardId, c.req.valid("json"));
      if (card === undefined) {
        throw notFound("Card", cardId);
      }
      return c.json(toCard(card), 200);
    })
    .openapi(moveCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const { columnId, beforeId } = c.req.valid("json");
      const card = await findCard(db, cardId);
      if (card === undefined) {
        throw notFound("Card", cardId);
      }
      const column = await columnOnBoard(columnId, card.boardId);
      const siblings = await listCardPositions(db, column.id);
      const position = positionBefore(
        siblings.filter((sibling) => sibling.id !== cardId),
        beforeId,
      );
      if (position === undefined) {
        throw invalidField("beforeId", BEFORE_ID_MESSAGE);
      }
      const moved = await updateCard(db, cardId, { columnId: column.id, position });
      if (moved === undefined) {
        throw notFound("Card", cardId);
      }
      return c.json(toCard(moved), 200);
    })
    .openapi(deleteCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      if (!(await deleteCard(db, cardId))) {
        throw notFound("Card", cardId);
      }
      return c.body(null, 204);
    });
}
