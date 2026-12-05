import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { invalidReferences } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { graphOf, lockedCardsOf, stripCardFromRules } from "../locks";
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
  unlockConditionField,
} from "../schemas";
import { findBoard, loadBoardContents } from "../store/boards";
import {
  type CardRow,
  deleteCard,
  findCard,
  insertCard,
  listCardPositions,
  updateCard,
} from "../store/cards";
import { type ColumnRow, findColumn } from "../store/columns";
import { listDependentIds, lockBoard } from "../store/dependencies";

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
  summary: "Edit a card's title, description or unlock rule",
  description:
    "An unlock rule may only reference the card's prerequisites. Set it to null to go back to the default: every prerequisite done.",
  request: {
    params: cardParams,
    body: jsonBody(
      z
        .strictObject({
          title: titleSchema.optional(),
          description: descriptionSchema.optional(),
          unlockCondition: unlockConditionField.optional(),
        })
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
  description: "Cards that required it have it removed from their unlock rules.",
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

  /** The card as the API returns it, with its lock state computed from the whole board. */
  async function cardResponse(card: CardRow) {
    const contents = await loadBoardContents(db, card.boardId);
    return toCard(card, lockedCardsOf(contents).has(card.id));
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
      return c.json(await cardResponse(card), 201);
    })
    .openapi(getCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const card = await findCard(db, cardId);
      if (card === undefined) {
        throw notFound("Card", cardId);
      }
      return c.json(await cardResponse(card), 200);
    })
    .openapi(updateCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const changes = c.req.valid("json");
      const updated = await db.transaction(async (tx) => {
        const card = await findCard(tx, cardId);
        if (card === undefined) {
          throw notFound("Card", cardId);
        }
        const rule = changes.unlockCondition;
        if (rule !== undefined && rule !== null) {
          await lockBoard(tx, card.boardId);
          const graph = graphOf(await loadBoardContents(tx, card.boardId));
          const outsiders = invalidReferences(cardId, rule, graph);
          if (outsiders.length > 0) {
            throw invalidField(
              "unlockCondition",
              `Only this card's prerequisites can be used; these are not: ${outsiders.join(", ")}.`,
            );
          }
        }
        return updateCard(tx, cardId, changes);
      });
      if (updated === undefined) {
        throw notFound("Card", cardId);
      }
      return c.json(await cardResponse(updated), 200);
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
      return c.json(await cardResponse(moved), 200);
    })
    .openapi(deleteCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      await db.transaction(async (tx) => {
        const card = await findCard(tx, cardId);
        if (card === undefined) {
          throw notFound("Card", cardId);
        }
        await lockBoard(tx, card.boardId);
        await stripCardFromRules(tx, cardId, await listDependentIds(tx, cardId));
        await deleteCard(tx, cardId);
      });
      return c.body(null, 204);
    });
}
