import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { CARD_SCALES, invalidReferences, judgeMove } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { graphOf, lockedCardsOf, stripCardFromRules } from "../locks";
import { positionBefore } from "../positions";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, ProblemError, problemContent } from "../problem";
import {
  beforeIdSchema,
  cardLevelsSchema,
  cardSchema,
  descriptionSchema,
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  jsonBody,
  jsonResponse,
  LEVEL_FIELDS,
  movedCardSchema,
  titleSchema,
  toCard,
  unlockConditionField,
  type Warning,
} from "../schemas";
import { findBoard, loadBoardContents, lockBoard } from "../store/boards";
import {
  type CardRow,
  deleteCard,
  findCard,
  findCardByNumber,
  insertCard,
  listCardPositions,
  updateCard,
} from "../store/cards";
import { type ColumnRow, findColumn } from "../store/columns";
import { listDependentIds } from "../store/dependencies";
import { listBoardScales } from "../store/scales";

const tags = ["Cards"];
const boardParams = z.object({ boardId: z.uuid() });
const cardParams = z.object({ cardId: z.uuid() });
const COLUMN_ID_MESSAGE = "Must be a column on the card's board.";
const BEFORE_ID_MESSAGE = "Must be another card in the target column.";

/** The levels a request gives a card: level ids, null for none, or undefined to leave them. */
interface CardLevels {
  readonly priorityId?: string | null | undefined;
  readonly complexityId?: string | null | undefined;
}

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
        ...cardLevelsSchema,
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

const getCardByNumberRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/cards/{number}",
  tags,
  summary: "Get a card by its number",
  description: "Cards are numbered per workspace, as people call them (#12), whatever their board.",
  request: {
    params: z.object({
      workspaceId: z.uuid(),
      number: z.coerce
        .number()
        .int()
        .positive()
        .openapi({ type: "integer", minimum: 1, example: 12 }),
    }),
  },
  responses: {
    200: jsonResponse("The card.", cardSchema),
    400: problemContent("The number is not a positive whole number."),
    404: problemContent("No such card in the workspace."),
  },
});

const updateCardRoute = createRoute({
  method: "patch",
  path: "/cards/{cardId}",
  tags,
  summary: "Edit a card's title, description, unlock rule or levels",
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
          ...cardLevelsSchema,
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
  description:
    "Moving a locked card to a later category (not_started, active, done) follows the board's lock policy: `block` refuses it, `warn` makes the move with a `movedWhileLocked` warning.",
  request: {
    params: cardParams,
    body: jsonBody(z.strictObject({ columnId: z.uuid(), beforeId: beforeIdSchema })),
  },
  responses: {
    200: jsonResponse("The moved card.", movedCardSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such card."),
    409: problemContent(
      "The board blocks moving this locked card forward (type `/problems/card-locked`), or another change moved cards at the same moment; retry.",
    ),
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

export function cardRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  /** The column a body names, if it is on the board, which `userId` can reach. */
  async function columnOnBoard(
    columnId: string,
    board: { id: string },
    userId: string,
  ): Promise<ColumnRow> {
    const column = await findColumn(db, columnId, userId);
    if (column === undefined || column.boardId !== board.id) {
      throw invalidField("columnId", COLUMN_ID_MESSAGE);
    }
    return column;
  }

  /**
   * Checks that the levels a request gives a card belong to the scales its board uses. Locks the
   * board first, so the board can't change scales between the check and the write.
   */
  async function checkLevels(
    tx: Database,
    board: { id: string; workspaceId: string },
    levels: CardLevels,
  ): Promise<void> {
    const kinds = CARD_SCALES.filter((kind) => typeof levels[LEVEL_FIELDS[kind]] === "string");
    if (kinds.length === 0) {
      return;
    }
    await lockBoard(tx, board.id);
    const scales = await listBoardScales(tx, board);
    for (const kind of kinds) {
      const field = LEVEL_FIELDS[kind];
      if (!scales[kind].levels.some((level) => level.id === levels[field])) {
        throw invalidField(field, `Must be a ${kind} level of the card's board, or null.`);
      }
    }
  }

  /** The card as the API returns it, with its lock state computed from the whole board. */
  async function cardResponse(card: CardRow) {
    const contents = await loadBoardContents(db, card.boardId);
    return toCard(card, lockedCardsOf(contents).has(card.id));
  }

  return createRouter()
    .openapi(createCardRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      const { columnId, beforeId, ...fields } = c.req.valid("json");
      const { userId } = principalOf(c);
      const board = await findBoard(db, boardId, userId);
      if (board === undefined) {
        throw notFound("Board", boardId);
      }
      const column = await columnOnBoard(columnId, board, userId);
      const position = positionBefore(await listCardPositions(db, column.id), beforeId);
      if (position === undefined) {
        throw invalidField("beforeId", BEFORE_ID_MESSAGE);
      }
      const card = await db.transaction(async (tx) => {
        await checkLevels(tx, board, fields);
        return insertCard(tx, {
          ...fields,
          workspaceId: board.workspaceId,
          boardId,
          columnId: column.id,
          position,
        });
      });
      return c.json(await cardResponse(card), 201);
    })
    .openapi(getCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const card = await findCard(db, cardId, principalOf(c).userId);
      if (card === undefined) {
        throw notFound("Card", cardId);
      }
      return c.json(await cardResponse(card), 200);
    })
    .openapi(getCardByNumberRoute, async (c) => {
      const { workspaceId, number } = c.req.valid("param");
      const card = await findCardByNumber(db, workspaceId, number, principalOf(c).userId);
      if (card === undefined) {
        throw notFound("Card", `#${number}`);
      }
      return c.json(await cardResponse(card), 200);
    })
    .openapi(updateCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const changes = c.req.valid("json");
      const updated = await db.transaction(async (tx) => {
        const card = await findCard(tx, cardId, principalOf(c).userId);
        if (card === undefined) {
          throw notFound("Card", cardId);
        }
        await checkLevels(tx, { id: card.boardId, workspaceId: card.workspaceId }, changes);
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
      const response = await db.transaction(async (tx) => {
        const found = await findCard(tx, cardId, principalOf(c).userId);
        if (found === undefined) {
          throw notFound("Card", cardId);
        }
        const board = await lockBoard(tx, found.boardId);
        const contents = await loadBoardContents(tx, found.boardId);
        // Read the card again under the lock: a concurrent move may have changed its column.
        const card = contents.cards.find((candidate) => candidate.id === cardId);
        if (board === undefined || card === undefined) {
          throw notFound("Card", cardId);
        }

        const from = contents.columns.find((column) => column.id === card.columnId);
        const to = contents.columns.find((column) => column.id === columnId);
        if (to === undefined) {
          throw invalidField("columnId", COLUMN_ID_MESSAGE);
        }
        if (from === undefined) {
          throw new Error(`Card ${cardId} sits in column ${card.columnId}, which is not loaded.`);
        }

        const locked = lockedCardsOf(contents).has(cardId);
        const verdict = judgeMove(
          { locked, from: from.category, to: to.category },
          board.lockPolicy,
        );
        if (verdict === "blocked") {
          throw new ProblemError(
            409,
            `Card ${cardId} is locked until its unlock rule is met, and this board blocks moving locked cards forward.`,
            { kind: "cardLocked" },
          );
        }

        const siblings = contents.cards.filter(
          (sibling) => sibling.columnId === to.id && sibling.id !== cardId,
        );
        const position = positionBefore(siblings, beforeId);
        if (position === undefined) {
          throw invalidField("beforeId", BEFORE_ID_MESSAGE);
        }
        const moved = await updateCard(tx, cardId, { columnId: to.id, position });
        if (moved === undefined) {
          throw notFound("Card", cardId);
        }

        const warnings: Warning[] =
          verdict === "warned"
            ? [
                {
                  code: "movedWhileLocked",
                  message: `Card ${cardId} is locked until its unlock rule is met; it was moved anyway because this board only warns.`,
                },
              ]
            : [];
        // A card's lock depends on its prerequisites, not on its own column.
        return { ...toCard(moved, locked), warnings };
      });
      return c.json(response, 200);
    })
    .openapi(deleteCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      await db.transaction(async (tx) => {
        const card = await findCard(tx, cardId, principalOf(c).userId);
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
