import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { BoardChange } from "@kanbranch/core";
import type { Database, DeletedLevel } from "@kanbranch/db";
import { changesAnything, valueChange, withoutUnchanged } from "../history";
import { assertRoomFor, DEFAULT_LIMITS, type Limits } from "../limits";
import { positionAgain, positionBefore } from "../positions";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, ProblemError, problemContent } from "../problem";
import {
  beforeIdSchema,
  cardScaleSchema,
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  jsonBody,
  jsonResponse,
  levelColorSchema,
  levelNameSchema,
  levelSchema,
  listOf,
  scaleSchema,
  toLevel,
  toScale,
} from "../schemas";
import { findBoard, lockBoard, lockWorkspaceBoards } from "../store/boards";
import { giveRatingsBack, listLostRatings, remapLevels, replaceLevel } from "../store/cards";
import { findDeletedPart, forgetDeletedPart, saveDeletedPart } from "../store/deleted-parts";
import { recordChange } from "../store/history";
import {
  deleteLevel,
  deleteScale,
  findLevel,
  findScale,
  hasLevelNamed,
  insertBoardScale,
  insertLevel,
  type LevelRow,
  listBoardScales,
  listLevels,
  listWorkspaceScales,
  restoreBoardScale,
  type ScaleWithLevels,
  updateLevel,
} from "../store/scales";
import { requireWorkspace } from "../workspace-access";

const tags = ["Levels"];
const workspaceParams = z.object({ workspaceId: z.uuid() });
const scaleParams = z.object({ scaleId: z.uuid() });
const levelParams = z.object({ levelId: z.uuid() });
const boardScaleParams = z.object({ boardId: z.uuid(), kind: cardScaleSchema });
const BEFORE_ID_MESSAGE = "Must be another level of the same scale.";
const FORBIDDEN = "Your role does not allow changing levels (owners and admins only).";

const listScalesRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/scales",
  tags,
  summary: "List a workspace's scales",
  description:
    "The workspace's own scales, one per kind, which its boards rate cards on until a board takes its own.",
  request: { params: workspaceParams },
  responses: {
    200: jsonResponse("The workspace's scales with their levels.", listOf(scaleSchema)),
    404: problemContent("No such workspace."),
  },
});

const createLevelRoute = createRoute({
  method: "post",
  path: "/scales/{scaleId}/levels",
  tags,
  summary: "Add a level to a scale",
  description: "Owners and admins only.",
  request: {
    params: scaleParams,
    body: jsonBody(
      z.strictObject({
        name: levelNameSchema,
        color: levelColorSchema.optional().openapi({ description: "Gray when left out." }),
        beforeId: beforeIdSchema,
      }),
    ),
  },
  responses: {
    201: jsonResponse("The new level.", levelSchema),
    400: problemContent("The body is invalid, or another level has the name."),
    403: problemContent(FORBIDDEN),
    404: problemContent("No such scale."),
    409: problemContent(
      `The scale has ${DEFAULT_LIMITS.levels} levels, the most it may unless the server sets another limit.`,
    ),
  },
});

const updateLevelRoute = createRoute({
  method: "patch",
  path: "/levels/{levelId}",
  tags,
  summary: "Rename a level or change its color",
  description: "Owners and admins only. Cards rated with it keep it.",
  request: {
    params: levelParams,
    body: jsonBody(
      z
        .strictObject({ name: levelNameSchema.optional(), color: levelColorSchema.optional() })
        .refine(hasAnyField, EMPTY_PATCH_MESSAGE),
    ),
  },
  responses: {
    200: jsonResponse("The changed level.", levelSchema),
    400: problemContent("The body is invalid, or another level has the name."),
    403: problemContent(FORBIDDEN),
    404: problemContent("No such level."),
  },
});

const moveLevelRoute = createRoute({
  method: "post",
  path: "/levels/{levelId}/move",
  tags,
  summary: "Move a level to another place on its scale",
  description: "Owners and admins only. Levels are ordered lowest first.",
  request: {
    params: levelParams,
    body: jsonBody(z.strictObject({ beforeId: beforeIdSchema })),
  },
  responses: {
    200: jsonResponse("The moved level.", levelSchema),
    400: problemContent("The body is invalid."),
    403: problemContent(FORBIDDEN),
    404: problemContent("No such level."),
    409: problemContent("Another change moved levels at the same moment; retry."),
  },
});

const deleteLevelRoute = createRoute({
  method: "delete",
  path: "/levels/{levelId}",
  tags,
  summary: "Delete a level",
  description:
    "Owners and admins only. The cards rated with it move to `moveCardsTo`, or have no level of its scale without it. A board keeps its own for 30 days, or as long as the server is set to, for `POST /levels/{levelId}/restore`.",
  request: {
    params: levelParams,
    query: z.object({
      moveCardsTo: z.uuid().optional().openapi({
        description: "Another level of the same scale, for the cards rated with this one.",
      }),
    }),
  },
  responses: {
    204: { description: "The level is gone." },
    400: problemContent("`moveCardsTo` is not another level of the same scale."),
    403: problemContent(FORBIDDEN),
    404: problemContent("No such level."),
    409: problemContent("A card was rated with it at the same moment; retry."),
  },
});

const ownScaleRoute = createRoute({
  method: "put",
  path: "/boards/{boardId}/scales/{kind}",
  tags,
  summary: "Give a board levels of its own",
  description:
    "Owners and admins only. The board gets a copy of its workspace's levels of this kind, which its cards are rated with from then on and which change apart from the workspace's. A board with levels of its own keeps them.",
  request: { params: boardScaleParams },
  responses: {
    200: jsonResponse("The board's levels, which it had already.", scaleSchema),
    201: jsonResponse("The board's new levels.", scaleSchema),
    403: problemContent(FORBIDDEN),
    404: problemContent("No such board."),
  },
});

const sharedScaleRoute = createRoute({
  method: "delete",
  path: "/boards/{boardId}/scales/{kind}",
  tags,
  summary: "Put a board back on its workspace's levels",
  description:
    "Owners and admins only. The board's own levels of this kind go. Its cards keep a level whose name the workspace's levels have too, whatever its case, and lose the others. The board keeps its own for 30 days, or as long as the server is set to, for `POST /scales/{scaleId}/restore`.",
  request: { params: boardScaleParams },
  responses: {
    204: { description: "The board rates its cards with its workspace's levels." },
    403: problemContent(FORBIDDEN),
    404: problemContent("No such board, or it has no levels of its own of this kind."),
  },
});

const restoreLevelRoute = createRoute({
  method: "post",
  path: "/levels/{levelId}/restore",
  tags,
  summary: "Restore a level deleted from a board's own",
  description:
    "Owners and admins only. The level gets back its id, name, color and place, and the cards it rated but those rated again since. Levels deleted from a workspace are not kept.",
  request: { params: levelParams },
  responses: {
    201: jsonResponse("The restored level.", levelSchema),
    403: problemContent(FORBIDDEN),
    404: problemContent("No such deleted level, or it was restored already."),
    409: problemContent(
      "Another level took its name, or its board gave up the levels it was one of.",
    ),
  },
});

const restoreScaleRoute = createRoute({
  method: "post",
  path: "/scales/{scaleId}/restore",
  tags,
  summary: "Give a board back the levels of its own it gave up",
  description:
    "Owners and admins only. The levels get back their ids and the cards they rated. Cards rated again since keep a level whose name these have too, whatever its case, and lose the others.",
  request: { params: scaleParams },
  responses: {
    201: jsonResponse("The board's levels.", scaleSchema),
    403: problemContent(FORBIDDEN),
    404: problemContent("No such deleted levels, or they were restored already."),
    409: problemContent("The board has other levels of its own of this kind."),
  },
});

export function scaleRoutes({ db, limits }: { db: Database; limits: Limits }): OpenAPIHono<AppEnv> {
  /**
   * The level, if the caller may change it. The board whose own it is, or every board of the
   * workspace that shares it when `reachesCards`, stays locked until the transaction ends.
   *
   * @throws ProblemError 404 when it doesn't exist or is in another workspace, 403 for members.
   */
  async function levelToChange(
    tx: Database,
    levelId: string,
    userId: string,
    { reachesCards = false }: { reachesCards?: boolean } = {},
  ) {
    const found = await findLevel(tx, levelId, userId);
    if (found === undefined) {
      throw notFound("Level", levelId);
    }
    await requireWorkspace(tx, found.workspaceId, userId, "manageScales");
    if (found.boardId !== null) {
      await lockBoard(tx, found.boardId);
    } else if (reachesCards) {
      await lockWorkspaceBoards(tx, found.workspaceId);
    } else {
      return found;
    }
    // Again, as it may have changed while this waited for the lock.
    const level = await findLevel(tx, levelId, userId);
    if (level === undefined) {
      throw notFound("Level", levelId);
    }
    return level;
  }

  /** Records a change to a level in the history of the board whose own it is, if it is one's. */
  async function recordOwnLevelChange(
    tx: Database,
    scale: { boardId: string | null; workspaceId: string },
    userId: string,
    change: BoardChange,
  ): Promise<void> {
    if (scale.boardId !== null) {
      const board = { id: scale.boardId, workspaceId: scale.workspaceId };
      await recordChange(tx, board, userId, change);
    }
  }

  async function checkNameIsFree(
    tx: Database,
    scaleId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    if (await hasLevelNamed(tx, scaleId, name, exceptId)) {
      throw invalidField("name", `Another level of this scale is named ${name}.`);
    }
  }

  /**
   * The board, locked until the transaction ends, with the scales it uses, if the caller may
   * change them.
   *
   * @throws ProblemError 404 when it doesn't exist or is in another workspace, 403 for members.
   */
  async function boardToRescale(tx: Database, boardId: string, userId: string) {
    const board = await findBoard(tx, boardId, userId);
    if (board === undefined) {
      throw notFound("Board", boardId);
    }
    await requireWorkspace(tx, board.workspaceId, userId, "manageScales");
    await lockBoard(tx, boardId);
    return { board, scales: await listBoardScales(tx, board) };
  }

  return createRouter()
    .openapi(listScalesRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await requireWorkspace(db, workspaceId, principalOf(c).userId);
      const scales = await listWorkspaceScales(db, workspaceId);
      return c.json({ items: scales.map(toScale) }, 200);
    })
    .openapi(createLevelRoute, async (c) => {
      const { scaleId } = c.req.valid("param");
      const { name, color, beforeId } = c.req.valid("json");
      const { userId } = principalOf(c);
      const level = await db.transaction(async (tx) => {
        const scale = await findScale(tx, scaleId, userId);
        if (scale === undefined) {
          throw notFound("Scale", scaleId);
        }
        await requireWorkspace(tx, scale.workspaceId, userId, "manageScales");
        await checkNameIsFree(tx, scaleId, name);
        const others = await listLevels(tx, scaleId);
        assertRoomFor(limits, "levels", others.length);
        const position = positionBefore(others, beforeId);
        if (position === undefined) {
          throw invalidField("beforeId", BEFORE_ID_MESSAGE);
        }
        const created = await insertLevel(tx, {
          workspaceId: scale.workspaceId,
          scaleId,
          name,
          color,
          position,
        });
        await recordOwnLevelChange(tx, scale, userId, {
          kind: "levelAdded",
          scale: scale.kind,
          level: created.name,
        });
        return created;
      });
      return c.json(toLevel(level), 201);
    })
    .openapi(updateLevelRoute, async (c) => {
      const { levelId } = c.req.valid("param");
      const changes = c.req.valid("json");
      const { userId } = principalOf(c);
      const updated = await db.transaction(async (tx) => {
        const before = await levelToChange(tx, levelId, userId);
        if (changes.name !== undefined) {
          await checkNameIsFree(tx, before.scaleId, changes.name, levelId);
        }
        const after = await updateLevel(tx, levelId, changes);
        if (after === undefined) {
          throw notFound("Level", levelId);
        }
        const edits = withoutUnchanged({
          name: valueChange(before.name, after.name),
          color: valueChange(before.color, after.color),
        });
        if (changesAnything(edits)) {
          await recordOwnLevelChange(tx, before, userId, {
            kind: "levelEdited",
            scale: before.kind,
            level: after.name,
            ...edits,
          });
        }
        return after;
      });
      return c.json(toLevel(updated), 200);
    })
    .openapi(moveLevelRoute, async (c) => {
      const { levelId } = c.req.valid("param");
      const { beforeId } = c.req.valid("json");
      const { userId } = principalOf(c);
      const moved = await db.transaction(async (tx) => {
        const level = await levelToChange(tx, levelId, userId);
        const levels = await listLevels(tx, level.scaleId);
        const siblings = levels.filter((sibling) => sibling.id !== levelId);
        const position = positionBefore(siblings, beforeId);
        if (position === undefined) {
          throw invalidField("beforeId", BEFORE_ID_MESSAGE);
        }
        const after = await updateLevel(tx, levelId, { position });
        if (after === undefined) {
          throw notFound("Level", levelId);
        }
        const next = siblings.find((sibling) => sibling.id === beforeId);
        const nextBefore = levels[levels.findIndex(({ id }) => id === levelId) + 1];
        if (next?.id !== nextBefore?.id) {
          await recordOwnLevelChange(tx, level, userId, {
            kind: "levelMoved",
            scale: level.kind,
            level: level.name,
            before: next?.name ?? null,
          });
        }
        return after;
      });
      return c.json(toLevel(moved), 200);
    })
    .openapi(ownScaleRoute, async (c) => {
      const { boardId, kind } = c.req.valid("param");
      const { userId } = principalOf(c);
      const { scale, created } = await db.transaction(async (tx) => {
        const { board, scales } = await boardToRescale(tx, boardId, userId);
        const used = scales[kind];
        if (used.boardId !== null) {
          return { scale: used, created: false };
        }
        const { scale: own, copies } = await insertBoardScale(tx, board, kind, used.levels);
        await remapLevels(tx, boardId, kind, copies, userId);
        await recordChange(tx, board, userId, {
          kind: "boardLevelsChanged",
          scale: kind,
          own: true,
        });
        return { scale: own, created: true };
      });
      return created ? c.json(toScale(scale), 201) : c.json(toScale(scale), 200);
    })
    .openapi(sharedScaleRoute, async (c) => {
      const { boardId, kind } = c.req.valid("param");
      const { userId } = principalOf(c);
      await db.transaction(async (tx) => {
        const { board, scales } = await boardToRescale(tx, boardId, userId);
        const own = scales[kind];
        if (own.boardId === null) {
          throw new ProblemError(404, `Board ${boardId} has no ${kind} levels of its own.`);
        }
        const shared = await workspaceScale(tx, board.workspaceId, kind);
        const replacements = levelsByName(own, shared);
        await saveDeletedPart(
          tx,
          { id: own.id, workspaceId: board.workspaceId, boardId },
          {
            kind: "scale",
            scale: kind,
            levels: own.levels.map(deletedLevel),
            ratings: await listLostRatings(tx, boardId, kind, replacements),
          },
        );
        await remapLevels(tx, boardId, kind, replacements, userId);
        await deleteScale(tx, own.id);
        await recordChange(tx, board, userId, {
          kind: "boardLevelsChanged",
          scale: kind,
          own: false,
        });
      });
      return c.body(null, 204);
    })
    .openapi(deleteLevelRoute, async (c) => {
      const { levelId } = c.req.valid("param");
      const { moveCardsTo } = c.req.valid("query");
      const { userId } = principalOf(c);
      await db.transaction(async (tx) => {
        const level = await levelToChange(tx, levelId, userId, { reachesCards: true });
        const replacement = (await listLevels(tx, level.scaleId)).find(
          ({ id }) => id === moveCardsTo && id !== levelId,
        );
        if (moveCardsTo !== undefined && replacement === undefined) {
          throw invalidField("moveCardsTo", BEFORE_ID_MESSAGE, "query");
        }
        if (level.boardId !== null) {
          await saveDeletedPart(
            tx,
            { id: levelId, workspaceId: level.workspaceId, boardId: level.boardId },
            {
              kind: "level",
              scaleId: level.scaleId,
              level: deletedLevel(level),
              ratings: await listLostRatings(
                tx,
                level.boardId,
                level.kind,
                new Map([[levelId, replacement?.id ?? null]]),
              ),
            },
          );
        }
        const cardCounts = await replaceLevel(
          tx,
          level.kind,
          levelId,
          replacement?.id ?? null,
          userId,
        );
        await deleteLevel(tx, levelId);
        const boardIds = level.boardId === null ? cardCounts.keys() : [level.boardId];
        for (const boardId of boardIds) {
          await recordChange(tx, { id: boardId, workspaceId: level.workspaceId }, userId, {
            kind: "levelDeleted",
            scale: level.kind,
            level: level.name,
            own: level.boardId !== null,
            cardCount: cardCounts.get(boardId) ?? 0,
            cardsMovedTo: replacement?.name ?? null,
          });
        }
      });
      return c.body(null, 204);
    })
    .openapi(restoreLevelRoute, async (c) => {
      const { levelId } = c.req.valid("param");
      const { userId } = principalOf(c);
      const level = await db.transaction(async (tx) => {
        const deleted = await findDeletedPart(tx, "level", levelId, userId);
        if (deleted === undefined) {
          throw notFound("Deleted level", levelId);
        }
        const { board, scales } = await boardToRescale(tx, deleted.boardId, userId);
        // Another request may have restored it while this one waited for the board.
        if (!(await forgetDeletedPart(tx, levelId))) {
          throw notFound("Deleted level", levelId);
        }
        const { scaleId, level: kept, ratings } = deleted.contents;
        const scale = Object.values(scales).find(({ id }) => id === scaleId);
        if (scale === undefined) {
          throw new ProblemError(
            409,
            `Board ${board.id} gave up the levels ${kept.name} was one of.`,
          );
        }
        if (await hasLevelNamed(tx, scaleId, kept.name)) {
          throw new ProblemError(409, `Another level of this scale is named ${kept.name}.`);
        }
        const restored = await insertLevel(tx, {
          ...kept,
          workspaceId: board.workspaceId,
          scaleId,
          position: positionAgain(scale.levels, kept.position),
        });
        const cardCount = await giveRatingsBack(tx, board.id, scale.kind, ratings, userId);
        await recordChange(tx, board, userId, {
          kind: "levelRestored",
          scale: scale.kind,
          level: restored.name,
          cardCount,
        });
        return restored;
      });
      return c.json(toLevel(level), 201);
    })
    .openapi(restoreScaleRoute, async (c) => {
      const { scaleId } = c.req.valid("param");
      const { userId } = principalOf(c);
      const scale = await db.transaction(async (tx) => {
        const deleted = await findDeletedPart(tx, "scale", scaleId, userId);
        if (deleted === undefined) {
          throw notFound("Deleted scale", scaleId);
        }
        const { board, scales } = await boardToRescale(tx, deleted.boardId, userId);
        if (!(await forgetDeletedPart(tx, scaleId))) {
          throw notFound("Deleted scale", scaleId);
        }
        const { scale: kind, levels, ratings } = deleted.contents;
        const shared = scales[kind];
        if (shared.boardId !== null) {
          throw new ProblemError(409, `Board ${board.id} has other ${kind} levels of its own.`);
        }
        const restored = await restoreBoardScale(tx, board, { id: scaleId, kind, levels });
        await giveRatingsBack(tx, board.id, kind, ratings, userId);
        await remapLevels(tx, board.id, kind, levelsByName(shared, restored), userId);
        await recordChange(tx, board, userId, {
          kind: "boardLevelsChanged",
          scale: kind,
          own: true,
        });
        return restored;
      });
      return c.json(toScale(scale), 201);
    });
}

/** What a deleted level is kept as. */
function deletedLevel({ id, name, color, position }: LevelRow): DeletedLevel {
  return { id, name, color, position };
}

/**
 * The workspace's own scale of `kind`.
 *
 * @throws Error if it has none, which every workspace has.
 */
async function workspaceScale(
  db: Database,
  workspaceId: string,
  kind: ScaleWithLevels["kind"],
): Promise<ScaleWithLevels> {
  const scale = (await listWorkspaceScales(db, workspaceId)).find((each) => each.kind === kind);
  if (scale === undefined) {
    throw new Error(`Workspace ${workspaceId} has no ${kind} scale.`);
  }
  return scale;
}

/** Each level of `from` with the level of `to` named the same, whatever its case, or null. */
function levelsByName(
  from: ScaleWithLevels,
  to: ScaleWithLevels,
): ReadonlyMap<string, string | null> {
  const byName = new Map(to.levels.map((level) => [level.name.toLowerCase(), level.id]));
  return new Map(
    from.levels.map((level) => [level.id, byName.get(level.name.toLowerCase()) ?? null]),
  );
}
