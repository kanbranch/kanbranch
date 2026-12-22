import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { positionBefore } from "../positions";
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
import { findBoard, lockBoard } from "../store/boards";
import { remapLevels, replaceLevel } from "../store/cards";
import { recordChange } from "../store/history";
import {
  deleteLevel,
  deleteScale,
  findLevel,
  findScale,
  hasLevelNamed,
  insertBoardScale,
  insertLevel,
  listBoardScales,
  listLevelPositions,
  listWorkspaceScales,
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
    "Owners and admins only. The cards rated with it move to `moveCardsTo`, or have no level of its scale without it.",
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
    "Owners and admins only. The board's own levels of this kind go. Its cards keep a level whose name the workspace's levels have too, whatever its case, and lose the others.",
  request: { params: boardScaleParams },
  responses: {
    204: { description: "The board rates its cards with its workspace's levels." },
    403: problemContent(FORBIDDEN),
    404: problemContent("No such board, or it has no levels of its own of this kind."),
  },
});

export function scaleRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  /**
   * The level, if the caller may change it.
   *
   * @throws ProblemError 404 when it doesn't exist or is in another workspace, 403 for members.
   */
  async function levelToChange(tx: Database, levelId: string, userId: string) {
    const level = await findLevel(tx, levelId, userId);
    if (level === undefined) {
      throw notFound("Level", levelId);
    }
    await requireWorkspace(tx, level.workspaceId, userId, "manageScales");
    return level;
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
      const scale = await findScale(db, scaleId, userId);
      if (scale === undefined) {
        throw notFound("Scale", scaleId);
      }
      await requireWorkspace(db, scale.workspaceId, userId, "manageScales");
      await checkNameIsFree(db, scaleId, name);
      const position = positionBefore(await listLevelPositions(db, scaleId), beforeId);
      if (position === undefined) {
        throw invalidField("beforeId", BEFORE_ID_MESSAGE);
      }
      const level = await insertLevel(db, {
        workspaceId: scale.workspaceId,
        scaleId,
        name,
        color,
        position,
      });
      return c.json(toLevel(level), 201);
    })
    .openapi(updateLevelRoute, async (c) => {
      const { levelId } = c.req.valid("param");
      const changes = c.req.valid("json");
      const level = await levelToChange(db, levelId, principalOf(c).userId);
      if (changes.name !== undefined) {
        await checkNameIsFree(db, level.scaleId, changes.name, levelId);
      }
      const updated = await updateLevel(db, levelId, changes);
      if (updated === undefined) {
        throw notFound("Level", levelId);
      }
      return c.json(toLevel(updated), 200);
    })
    .openapi(moveLevelRoute, async (c) => {
      const { levelId } = c.req.valid("param");
      const { beforeId } = c.req.valid("json");
      const level = await levelToChange(db, levelId, principalOf(c).userId);
      const siblings = await listLevelPositions(db, level.scaleId);
      const position = positionBefore(
        siblings.filter((sibling) => sibling.id !== levelId),
        beforeId,
      );
      if (position === undefined) {
        throw invalidField("beforeId", BEFORE_ID_MESSAGE);
      }
      const moved = await updateLevel(db, levelId, { position });
      if (moved === undefined) {
        throw notFound("Level", levelId);
      }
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
        await remapLevels(tx, boardId, kind, levelsByName(own, shared), userId);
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
        const level = await levelToChange(tx, levelId, userId);
        if (moveCardsTo !== undefined) {
          const siblings = await listLevelPositions(tx, level.scaleId);
          if (moveCardsTo === levelId || !siblings.some(({ id }) => id === moveCardsTo)) {
            throw invalidField("moveCardsTo", BEFORE_ID_MESSAGE, "query");
          }
        }
        await replaceLevel(tx, level.kind, levelId, moveCardsTo ?? null, userId);
        await deleteLevel(tx, levelId);
      });
      return c.body(null, 204);
    });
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
