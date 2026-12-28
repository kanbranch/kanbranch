import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  CARD_SCALES,
  type CardEdits,
  type CardScale,
  type Dependency,
  guardedArray,
  invalidReferences,
  judgeMove,
} from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { cardRestoration, restorationLoss } from "../card-restoration";
import { cardRevision, matchesRevision } from "../card-revision";
import { cardAtChange, recordCardEdit, setChange } from "../history";
import { assertRoomFor, DEFAULT_LIMITS, type Limits } from "../limits";
import { graphOf, lockedCardsOf, stripCardFromRules } from "../locks";
import { arrangedOrder, orderWithBefore, withSequentialPositions } from "../positions";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, ProblemError, problemContent } from "../problem";
import {
  beforeIdSchema,
  cardLevelsSchema,
  cardSchema,
  deletedCardSchema,
  descriptionSchema,
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  jsonBody,
  jsonResponse,
  LEVEL_FIELDS,
  listOf,
  movedCardSchema,
  prerequisiteIdsField,
  restoredCardSchema,
  tagIdsField,
  titleSchema,
  toCard,
  toDeletedCard,
  toWorkspaceCard,
  unlockConditionField,
  type Warning,
  workspaceCardSchema,
} from "../schemas";
import {
  type BoardContents,
  type BoardRow,
  findBoard,
  loadBoardContents,
  lockBoard,
} from "../store/boards";
import {
  forgetPositions,
  type PlaceOwner,
  setOwnPositions,
  setOwnTreeSpots,
  type ViewedCardRow,
  viewedBy,
} from "../store/card-places";
import {
  ARRIVING_NOW,
  type CardRow,
  deleteCard,
  findCard,
  findCardByNumber,
  insertCard,
  listCardsById,
  listWorkspaceCards,
  lockCard,
  restoreCard,
  touchCard,
  updateCard,
} from "../store/cards";
import { type ColumnRow, findColumn } from "../store/columns";
import {
  findDeletedCard,
  findDeletedCardByNumber,
  forgetDeletedCard,
  saveDeletedCard,
} from "../store/deleted-cards";
import { deleteDependency, insertDependency, listDependentIds } from "../store/dependencies";
import { recordChange } from "../store/history";
import { listBoardScales } from "../store/scales";
import { listCardTagIds, listTags, setCardTags, strangerTagIds } from "../store/tags";
import { findWorkspace } from "../store/workspaces";

const tags = ["Cards"];
const boardParams = z.object({ boardId: z.uuid() });
const cardParams = z.object({ cardId: z.uuid() });
const cardNumberParams = z.object({
  workspaceId: z.uuid(),
  number: z.coerce.number().int().positive().openapi({ type: "integer", minimum: 1, example: 12 }),
});
const COLUMN_ID_MESSAGE = "Must be a column on the card's board.";
const BEFORE_ID_MESSAGE = "Must be another card in the target column.";
/** The most tags a search of a workspace's cards may ask for, far more than people combine. */
const MAX_TAG_FILTER = 20;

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
        tagIds: tagIdsField,
      }),
    ),
  },
  responses: {
    201: jsonResponse("The new card.", cardSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such board."),
    409: problemContent(
      `The board has ${DEFAULT_LIMITS.cards} cards, the most it may unless the server sets another limit.`,
    ),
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

const listWorkspaceCardsRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/cards",
  tags,
  summary: "List or find a workspace's cards",
  description:
    "Across its boards, most recently changed first. With `q`, only the cards whose title or description contains each of its words, whatever their case, those whose title has them all first. With `tagId`, only the cards with each of these tags.",
  request: {
    params: z.object({ workspaceId: z.uuid() }),
    query: z.object({
      q: z.string().max(200).optional().openapi({
        description: "Words to look for, separated by spaces.",
        example: "login error",
      }),
      tagId: z
        .union([z.uuid(), z.array(z.uuid()).max(MAX_TAG_FILTER)])
        .optional()
        .openapi({ description: "A tag the cards must have, given once per tag." }),
      limit: z.coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .default(20)
        .openapi({ type: "integer", minimum: 1, maximum: 100, default: 20 }),
    }),
  },
  responses: {
    200: jsonResponse("The cards, at most `limit` of them.", listOf(workspaceCardSchema)),
    400: problemContent("The query is invalid."),
    404: problemContent("No such workspace."),
  },
});

const getCardByNumberRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/cards/{number}",
  tags,
  summary: "Get a card by its number",
  description: "Cards are numbered per workspace, as people call them (#12), whatever their board.",
  request: {
    params: cardNumberParams,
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
  summary: "Edit a card's title, description, unlock rule, levels, tags or prerequisites",
  description:
    "An unlock rule may only reference the card's prerequisites, those `prerequisiteIds` gives it included. Set it to null to go back to the default: every prerequisite done. `tagIds` replaces the card's tags, and `prerequisiteIds` the cards it requires, which leave its rule when it no longer requires them, unless the request sets the rule too. With `If-Match`, the edit is only made if the card's title, description and rule are still as they were when it was read.",
  request: {
    params: cardParams,
    headers: z.object({
      "if-match": z.string().optional().openapi({
        description:
          'The card\'s `revision` as you read it, in quotes: `"<revision>"`. Leave it out to replace what others saved meanwhile.',
      }),
    }),
    body: jsonBody(
      z
        .strictObject({
          title: titleSchema.optional(),
          description: descriptionSchema.optional(),
          unlockCondition: unlockConditionField.optional(),
          ...cardLevelsSchema,
          tagIds: tagIdsField,
          prerequisiteIds: prerequisiteIdsField,
        })
        .refine(hasAnyField, EMPTY_PATCH_MESSAGE),
    ),
  },
  responses: {
    200: jsonResponse("The updated card.", cardSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such card."),
    409: problemContent("The prerequisites would close a cycle; `cycle` lists it."),
    412: problemContent(
      "The card's title, description or rule changed since `If-Match`'s revision (type `/problems/card-changed`, with the card's `revision` now).",
    ),
  },
});

const moveCardRoute = createRoute({
  method: "post",
  path: "/cards/{cardId}/move",
  tags,
  summary: "Move a card within its column or to another column",
  description:
    "Its place in the column, before `beforeId` or last, is in your own order: others' stay as they were, and a card coming into a column shows first in theirs, as one they haven't placed. Moving a locked card to a later category (not_started, active, done) follows the board's lock policy: `block` refuses it, `warn` makes the move with a `movedWhileLocked` warning.",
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

const arrangeCardsRoute = createRoute({
  method: "put",
  path: "/columns/{columnId}/card-order",
  tags,
  summary: "Put a column's cards in a new order of your own",
  description:
    "The cards named go first, in the order given, and the column's other cards after them, in the order you saw them. The order is yours alone: others' stay as they were, and the cards' `updatedAt` too.",
  request: {
    params: z.object({ columnId: z.uuid() }),
    body: jsonBody(
      z.strictObject({
        cardIds: guardedArray(z.uuid())
          .min(1)
          .refine((ids) => new Set(ids).size === ids.length, "Must name each card once."),
      }),
    ),
  },
  responses: {
    200: jsonResponse("The column's cards, in their new order.", listOf(cardSchema)),
    400: problemContent("The body is invalid."),
    404: problemContent("No such column."),
    409: problemContent(
      "A card named is not in the column, e.g. because another change moved it meanwhile; fetch the board and retry.",
    ),
  },
});

const deleteCardRoute = createRoute({
  method: "delete",
  path: "/cards/{cardId}",
  tags,
  summary: "Delete a card and its dependencies",
  description:
    "Cards that required it have it removed from their unlock rules. Its board keeps what it held for 30 days, or as long as the server is set to, so `POST /cards/{cardId}/restore` can put it back.",
  request: { params: cardParams },
  responses: {
    204: { description: "The card is gone." },
    404: problemContent("No such card."),
  },
});

const getDeletedCardByNumberRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/deleted-cards/{number}",
  tags,
  summary: "Get a deleted card by its number",
  description:
    "Finds a deleted card its board still keeps, for 30 days, or as long as the server is set to, to restore it with `POST /cards/{cardId}/restore`.",
  request: { params: cardNumberParams },
  responses: {
    200: jsonResponse("The deleted card.", deletedCardSchema),
    400: problemContent("The number is not a positive whole number."),
    404: problemContent("No deleted card with this number is kept in the workspace."),
  },
});

const restoreCardRoute = createRoute({
  method: "post",
  path: "/cards/{cardId}/restore",
  tags,
  summary: "Restore a deleted card",
  description:
    "Puts a deleted card back on its board with its id, number and contents: in its column, or in the first not-started column when its column is gone. Like a card new to its column, it shows first in everyone's own order, but yours: you get back the places whoever deleted it had given it, in its column and in the tree. It keeps the levels and tags that still exist and its links to cards still on the board, but those that would now close a cycle, and its rule forgets the prerequisites it doesn't get back. The cards that required it wait on it in their rules again, unless their rules changed since. `lost` says what it did not get back.",
  request: { params: cardParams },
  responses: {
    201: jsonResponse("The card, back on its board.", restoredCardSchema),
    404: problemContent("No deleted card with this id, or it was restored already."),
    409: problemContent(
      `Its board has no column to put it in, or ${DEFAULT_LIMITS.cards} cards, the most it may unless the server sets another limit.`,
    ),
  },
});

export function cardRoutes({ db, limits }: { db: Database; limits: Limits }): OpenAPIHono<AppEnv> {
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

  /**
   * Locks the card, and its board first, so it stays as read until the transaction ends.
   *
   * @throws ProblemError 404 when either is gone.
   */
  async function lockCardAndBoard(
    tx: Database,
    card: CardRow,
  ): Promise<{ board: BoardRow; card: CardRow }> {
    const board = await lockBoard(tx, card.boardId);
    const locked = await lockCard(tx, card.id);
    if (board === undefined || locked === undefined) {
      throw notFound("Card", card.id);
    }
    return { board, card: locked };
  }

  /**
   * Checks the card is still as the writer read it.
   *
   * @throws ProblemError 412 `cardChanged` when its revision isn't one `ifMatch` names.
   */
  function checkUnchanged(card: CardRow, ifMatch: string): void {
    const revision = cardRevision(card);
    if (!matchesRevision(ifMatch, revision)) {
      throw new ProblemError(
        412,
        `Card #${card.number} changed since you read it: its title, description or unlock rule is not as it was then.`,
        { kind: "cardChanged", revision },
      );
    }
  }

  /** Gives the card exactly `tagIds` and says how its tags changed, by name. */
  async function replaceTags(tx: Database, card: CardRow, tagIds: readonly string[]) {
    await checkTags(tx, card.workspaceId, tagIds);
    const before = await listCardTagIds(tx, card.id);
    await setCardTags(tx, card, tagIds);
    const names = new Map((await listTags(tx, card.workspaceId)).map(({ id, name }) => [id, name]));
    return setChange(before, tagIds, (id) => names.get(id));
  }

  /**
   * Checks that the tags a request gives a card are its workspace's.
   *
   * @throws ProblemError 400 naming those that are not.
   */
  async function checkTags(
    tx: Database,
    workspaceId: string,
    tagIds: readonly string[] | undefined,
  ): Promise<void> {
    const strangers = await strangerTagIds(tx, workspaceId, tagIds ?? []);
    if (strangers.length > 0) {
      throw invalidField(
        "tagIds",
        `Must be tags of the card's workspace; these are not: ${strangers.join(", ")}.`,
      );
    }
  }

  /**
   * Makes `card` require exactly `prerequisiteIds`, cards of its board, whose `contents` were
   * read under its lock. With `stripRule`, the cards it no longer requires leave its rule, as when
   * a link is removed alone; without it, the request sets the rule itself.
   *
   * @returns The board's dependencies afterwards.
   * @throws ProblemError 400 naming the cards not on its board, or 409 with the cycle they close.
   */
  async function replacePrerequisites(
    tx: Database,
    card: CardRow,
    contents: BoardContents,
    prerequisiteIds: readonly string[],
    { stripRule, changedBy }: { stripRule: boolean; changedBy: string },
  ): Promise<Dependency[]> {
    const onBoard = new Set(contents.cards.map(({ id }) => id));
    const strangers = prerequisiteIds.filter((id) => !onBoard.has(id));
    if (strangers.length > 0) {
      throw invalidField(
        "prerequisiteIds",
        `Must be cards on the same board; these are not: ${strangers.join(", ")}.`,
      );
    }
    const wanted = new Set(prerequisiteIds);
    const current = contents.dependencies
      .filter(({ dependent }) => dependent === card.id)
      .map(({ prerequisite }) => prerequisite);
    const removed = current.filter((id) => !wanted.has(id));
    const added = prerequisiteIds.filter((id) => !current.includes(id));
    const dependencies = [
      ...contents.dependencies.filter(
        ({ prerequisite, dependent }) => dependent !== card.id || wanted.has(prerequisite),
      ),
      ...added.map((prerequisite) => ({ prerequisite, dependent: card.id })),
    ];
    const cycle = graphOf({ ...contents, dependencies }).findCycle();
    if (cycle !== undefined) {
      throw new ProblemError(
        409,
        `These prerequisites would close a cycle: ${cycle.join(" -> ")}.`,
        { kind: "dependencyCycle", cycle },
      );
    }
    for (const prerequisite of removed) {
      await deleteDependency(tx, { prerequisite, dependent: card.id });
    }
    for (const prerequisiteId of added) {
      await insertDependency(tx, {
        workspaceId: card.workspaceId,
        boardId: card.boardId,
        prerequisiteId,
        dependentId: card.id,
      });
    }
    if (stripRule) {
      for (const prerequisite of removed) {
        await stripCardFromRules(tx, prerequisite, [card.id], changedBy);
      }
    }
    return dependencies;
  }

  /**
   * The card as the API returns it to `viewerId`, with its lock state and tags from the whole
   * board.
   */
  async function cardResponse(card: CardRow, viewerId: string) {
    const contents = await loadBoardContents(db, card.boardId, viewerId);
    const viewed = contents.cards.find(({ id }) => id === card.id);
    return toCard(
      { ...(viewed ?? (await viewedBy(db, card, viewerId))), ...card },
      lockedCardsOf(contents).has(card.id),
      contents.tagIdsByCard.get(card.id) ?? [],
    );
  }

  /**
   * Gives the cards of a column their places in the owner's order of it, `order` their ids.
   *
   * @returns Each card's place, by its id.
   */
  async function setOwnOrder(
    tx: Database,
    owner: PlaceOwner,
    order: readonly string[],
  ): Promise<Map<string, string>> {
    const positions = withSequentialPositions(order.map((id) => ({ id })));
    await setOwnPositions(tx, owner, positions);
    return new Map(positions.map(({ id, position }) => [id, position]));
  }

  return createRouter()
    .openapi(createCardRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      const { columnId, beforeId, tagIds, ...fields } = c.req.valid("json");
      const { userId } = principalOf(c);
      const board = await findBoard(db, boardId, userId);
      if (board === undefined) {
        throw notFound("Board", boardId);
      }
      const column = await columnOnBoard(columnId, board, userId);
      const card = await db.transaction(async (tx) => {
        await checkLevels(tx, board, fields);
        await checkTags(tx, board.workspaceId, tagIds);
        const contents = await loadBoardContents(tx, boardId, userId);
        assertRoomFor(limits, "cards", contents.cards.length);
        const siblings = cardIdsIn(contents, column.id);
        if (beforeId !== undefined && !siblings.includes(beforeId)) {
          throw invalidField("beforeId", BEFORE_ID_MESSAGE);
        }
        const inserted = await insertCard(tx, {
          ...fields,
          workspaceId: board.workspaceId,
          boardId,
          columnId: column.id,
          createdBy: userId,
        });
        const order = orderWithBefore(siblings, inserted.id, beforeId) ?? [];
        await setOwnOrder(tx, { userId, boardId }, order);
        if (tagIds !== undefined) {
          await setCardTags(tx, inserted, tagIds);
        }
        await recordChange(tx, board, userId, {
          kind: "cardAdded",
          card: cardAtChange(inserted),
          column: column.name,
        });
        return inserted;
      });
      return c.json(await cardResponse(card, userId), 201);
    })
    .openapi(getCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const { userId } = principalOf(c);
      const card = await findCard(db, cardId, userId);
      if (card === undefined) {
        throw notFound("Card", cardId);
      }
      return c.json(await cardResponse(card, userId), 200);
    })
    .openapi(listWorkspaceCardsRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const { q = "", tagId = [], limit } = c.req.valid("query");
      if ((await findWorkspace(db, workspaceId, principalOf(c).userId)) === undefined) {
        throw notFound("Workspace", workspaceId);
      }
      const words = [
        ...new Set(
          q
            .toLowerCase()
            .split(/\s+/)
            .filter((word) => word !== ""),
        ),
      ];
      const tagIds = typeof tagId === "string" ? [tagId] : [...new Set(tagId)];
      const rows = await listWorkspaceCards(db, workspaceId, { words, tagIds, limit });
      return c.json({ items: rows.map(toWorkspaceCard) }, 200);
    })
    .openapi(getCardByNumberRoute, async (c) => {
      const { workspaceId, number } = c.req.valid("param");
      const { userId } = principalOf(c);
      const card = await findCardByNumber(db, workspaceId, number, userId);
      if (card === undefined) {
        throw notFound("Card", `#${number}`);
      }
      return c.json(await cardResponse(card, userId), 200);
    })
    .openapi(updateCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const { tagIds, prerequisiteIds, ...changes } = c.req.valid("json");
      const { "if-match": ifMatch } = c.req.valid("header");
      const { userId } = principalOf(c);
      const updated = await db.transaction(async (tx) => {
        const found = await findCard(tx, cardId, userId);
        if (found === undefined) {
          throw notFound("Card", cardId);
        }
        const { board, card } = await lockCardAndBoard(tx, found);
        if (ifMatch !== undefined) {
          checkUnchanged(card, ifMatch);
        }
        await checkLevels(tx, board, changes);
        const rule = changes.unlockCondition;
        let prerequisites: CardEdits["prerequisites"];
        if (prerequisiteIds !== undefined || (rule !== undefined && rule !== null)) {
          const contents = await loadBoardContents(tx, card.boardId, userId);
          if (prerequisiteIds !== undefined) {
            const cardsById = new Map(contents.cards.map((each) => [each.id, each]));
            const current = contents.dependencies
              .filter(({ dependent }) => dependent === cardId)
              .map(({ prerequisite }) => prerequisite);
            prerequisites = setChange(current, prerequisiteIds, (id) => {
              const prerequisite = cardsById.get(id);
              return prerequisite && cardAtChange(prerequisite);
            });
          }
          const dependencies =
            prerequisiteIds === undefined
              ? contents.dependencies
              : await replacePrerequisites(tx, card, contents, prerequisiteIds, {
                  stripRule: rule === undefined,
                  changedBy: userId,
                });
          const outsiders =
            rule === undefined || rule === null
              ? []
              : invalidReferences(cardId, rule, graphOf({ ...contents, dependencies }));
          if (outsiders.length > 0) {
            throw invalidField(
              "unlockCondition",
              `Only this card's prerequisites can be used; these are not: ${outsiders.join(", ")}.`,
            );
          }
        }
        const tagChange = tagIds === undefined ? undefined : await replaceTags(tx, card, tagIds);
        const after = hasAnyField(changes)
          ? await updateCard(tx, cardId, userId, changes)
          : await touchCard(tx, cardId, userId);
        if (after !== undefined) {
          await recordCardEdit(tx, userId, card, after, { tags: tagChange, prerequisites });
        }
        return after;
      });
      if (updated === undefined) {
        throw notFound("Card", cardId);
      }
      return c.json(await cardResponse(updated, userId), 200);
    })
    .openapi(moveCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const { columnId, beforeId } = c.req.valid("json");
      const { userId } = principalOf(c);
      const response = await db.transaction(async (tx) => {
        const found = await findCard(tx, cardId, userId);
        if (found === undefined) {
          throw notFound("Card", cardId);
        }
        const board = await lockBoard(tx, found.boardId);
        const contents = await loadBoardContents(tx, found.boardId, userId);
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

        const siblings = cardIdsIn(contents, to.id).filter((id) => id !== cardId);
        const order = orderWithBefore(siblings, cardId, beforeId);
        if (order === undefined) {
          throw invalidField("beforeId", BEFORE_ID_MESSAGE);
        }
        let moved: ViewedCardRow = card;
        if (from.id !== to.id) {
          const changed = await updateCard(tx, cardId, userId, {
            columnId: to.id,
            arrivedAt: ARRIVING_NOW,
          });
          if (changed === undefined) {
            throw notFound("Card", cardId);
          }
          moved = { ...card, ...changed };
          await forgetPositions(tx, cardId);
          await recordChange(tx, board, userId, {
            kind: "cardMoved",
            card: cardAtChange(moved),
            from: from.name,
            to: to.name,
          });
        }
        const positions = await setOwnOrder(tx, { userId, boardId: board.id }, order);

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
        return {
          ...toCard(
            { ...moved, position: positions.get(cardId) ?? null },
            locked,
            contents.tagIdsByCard.get(cardId) ?? [],
          ),
          warnings,
        };
      });
      return c.json(response, 200);
    })
    .openapi(arrangeCardsRoute, async (c) => {
      const { columnId } = c.req.valid("param");
      const { cardIds } = c.req.valid("json");
      const { userId } = principalOf(c);
      const items = await db.transaction(async (tx) => {
        const found = await findColumn(tx, columnId, userId);
        if (found === undefined) {
          throw notFound("Column", columnId);
        }
        // Moves to other columns wait, so the cards named stay in it.
        await lockBoard(tx, found.boardId);
        const contents = await loadBoardContents(tx, found.boardId, userId);
        if (!contents.columns.some((column) => column.id === columnId)) {
          throw notFound("Column", columnId);
        }
        const siblings = contents.cards.filter((card) => card.columnId === columnId);
        const stranger = cardIds.find((id) => !siblings.some((card) => card.id === id));
        if (stranger !== undefined) {
          throw new ProblemError(
            409,
            `Card ${stranger} is not in column ${columnId}; another change may have moved it. Fetch the board and try again.`,
          );
        }
        const order = arrangedOrder(
          siblings.map(({ id }) => id),
          cardIds,
        );
        const positions = await setOwnOrder(tx, { userId, boardId: found.boardId }, order);
        const locked = lockedCardsOf(contents);
        const cardsById = new Map(siblings.map((card) => [card.id, card]));
        return order.flatMap((id) => {
          const card = cardsById.get(id);
          return card === undefined
            ? []
            : [
                toCard(
                  { ...card, position: positions.get(id) ?? null },
                  locked.has(id),
                  contents.tagIdsByCard.get(id) ?? [],
                ),
              ];
        });
      });
      return c.json({ items }, 200);
    })
    .openapi(deleteCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      await db.transaction(async (tx) => {
        const { userId } = principalOf(c);
        const found = await findCard(tx, cardId, userId);
        if (found === undefined) {
          throw notFound("Card", cardId);
        }
        const { board, card } = await lockCardAndBoard(tx, found);
        const contents = await loadBoardContents(tx, board.id, userId);
        const place = contents.cards.find(({ id }) => id === cardId);
        const dependentIds = await listDependentIds(tx, cardId);
        const rulesBefore = new Map(
          contents.cards.map(({ id, unlockCondition }) => [id, unlockCondition]),
        );
        await stripCardFromRules(tx, cardId, dependentIds, userId);
        const dependents = await listCardsById(tx, dependentIds);
        await saveDeletedCard(
          tx,
          card,
          {
            columnId: card.columnId,
            title: card.title,
            description: card.description,
            position: place?.position ?? null,
            unlockCondition: card.unlockCondition,
            priorityId: card.priorityId,
            complexityId: card.complexityId,
            tagIds: contents.tagIdsByCard.get(cardId) ?? [],
            prerequisiteIds: contents.dependencies
              .filter(({ dependent }) => dependent === cardId)
              .map(({ prerequisite }) => prerequisite),
            dependents: dependents.map((dependent) => ({
              cardId: dependent.id,
              ruleBefore: rulesBefore.get(dependent.id) ?? null,
              ruleAfter: dependent.unlockCondition,
            })),
            treeX: place?.treeX ?? null,
            treeY: place?.treeY ?? null,
            createdBy: card.createdBy,
            createdAt: card.createdAt.toISOString(),
          },
          userId,
        );
        await deleteCard(tx, cardId);
        await recordChange(tx, board, userId, { kind: "cardDeleted", card: cardAtChange(card) });
      });
      return c.body(null, 204);
    })
    .openapi(getDeletedCardByNumberRoute, async (c) => {
      const { workspaceId, number } = c.req.valid("param");
      const deleted = await findDeletedCardByNumber(db, workspaceId, number, principalOf(c).userId);
      if (deleted === undefined) {
        throw notFound("Deleted card", `#${number}`);
      }
      return c.json(toDeletedCard(deleted), 200);
    })
    .openapi(restoreCardRoute, async (c) => {
      const { cardId } = c.req.valid("param");
      const { userId } = principalOf(c);
      const { card, lost } = await db.transaction(async (tx) => {
        const deleted = await findDeletedCard(tx, cardId, userId);
        const board = deleted && (await lockBoard(tx, deleted.boardId));
        // Another request may have restored it while this one waited for the board.
        if (
          deleted === undefined ||
          board === undefined ||
          !(await forgetDeletedCard(tx, cardId))
        ) {
          throw notFound("Deleted card", cardId);
        }
        const [contents, scales, tags] = await Promise.all([
          loadBoardContents(tx, board.id, userId),
          listBoardScales(tx, board),
          listTags(tx, board.workspaceId),
        ]);
        assertRoomFor(limits, "cards", contents.cards.length);
        const levelIdsOf = (kind: CardScale) => new Set(scales[kind].levels.map(({ id }) => id));
        const restoration = cardRestoration(cardId, deleted.contents, {
          contents,
          levelIds: { priority: levelIdsOf("priority"), complexity: levelIdsOf("complexity") },
          tagIds: new Set(tags.map(({ id }) => id)),
        });
        if (restoration === undefined) {
          throw new ProblemError(
            409,
            `Board ${board.id} has no column to put card #${deleted.number} in. Add one first.`,
          );
        }
        const card = await restoreCard(tx, {
          id: cardId,
          workspaceId: board.workspaceId,
          boardId: board.id,
          columnId: restoration.column.id,
          number: deleted.number,
          title: deleted.contents.title,
          description: deleted.contents.description,
          unlockCondition: restoration.unlockCondition,
          priorityId: restoration.priorityId,
          complexityId: restoration.complexityId,
          createdBy: deleted.contents.createdBy,
          createdAt: new Date(deleted.contents.createdAt),
          restoredBy: userId,
        });
        await setCardTags(tx, card, restoration.tagIds);
        const owner = { userId, boardId: board.id };
        if (restoration.position !== null) {
          await setOwnPositions(tx, owner, [{ id: cardId, position: restoration.position }]);
        }
        const { treeX = null, treeY = null } = deleted.contents;
        if (treeX !== null && treeY !== null) {
          await setOwnTreeSpots(tx, owner, [{ cardId, spot: { x: treeX, y: treeY } }]);
        }
        for (const { prerequisite, dependent } of restoration.dependencies) {
          await insertDependency(tx, {
            workspaceId: board.workspaceId,
            boardId: board.id,
            prerequisiteId: prerequisite,
            dependentId: dependent,
          });
        }
        for (const { cardId: dependentId, unlockCondition } of restoration.rules) {
          await updateCard(tx, dependentId, userId, { unlockCondition });
        }
        await recordChange(tx, board, userId, {
          kind: "cardRestored",
          card: cardAtChange(card),
          column: restoration.column.name,
        });
        return { card, lost: restorationLoss(cardId, deleted.contents, restoration) };
      });
      return c.json({ ...(await cardResponse(card, userId)), lost }, 201);
    });
}

/** The ids of the column's cards in `contents`, in the order their viewer sees them. */
function cardIdsIn(contents: BoardContents, columnId: string): string[] {
  return contents.cards.filter((card) => card.columnId === columnId).map(({ id }) => id);
}
