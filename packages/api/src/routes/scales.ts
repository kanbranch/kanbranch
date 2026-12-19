import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { positionBefore } from "../positions";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, problemContent } from "../problem";
import {
  beforeIdSchema,
  jsonBody,
  jsonResponse,
  levelNameSchema,
  levelSchema,
  listOf,
  scaleSchema,
  toLevel,
  toScale,
} from "../schemas";
import { replaceLevel } from "../store/cards";
import {
  deleteLevel,
  findLevel,
  findScale,
  hasLevelNamed,
  insertLevel,
  listLevelPositions,
  listWorkspaceScales,
  updateLevel,
} from "../store/scales";
import { requireWorkspace } from "../workspace-access";

const tags = ["Levels"];
const workspaceParams = z.object({ workspaceId: z.uuid() });
const scaleParams = z.object({ scaleId: z.uuid() });
const levelParams = z.object({ levelId: z.uuid() });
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
    body: jsonBody(z.strictObject({ name: levelNameSchema, beforeId: beforeIdSchema })),
  },
  responses: {
    201: jsonResponse("The new level.", levelSchema),
    400: problemContent("The body is invalid, or another level has the name."),
    403: problemContent(FORBIDDEN),
    404: problemContent("No such scale."),
  },
});

const renameLevelRoute = createRoute({
  method: "patch",
  path: "/levels/{levelId}",
  tags,
  summary: "Rename a level",
  description: "Owners and admins only. Cards rated with it keep it.",
  request: {
    params: levelParams,
    body: jsonBody(z.strictObject({ name: levelNameSchema })),
  },
  responses: {
    200: jsonResponse("The renamed level.", levelSchema),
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

  return createRouter()
    .openapi(listScalesRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await requireWorkspace(db, workspaceId, principalOf(c).userId);
      const scales = await listWorkspaceScales(db, workspaceId);
      return c.json({ items: scales.map(toScale) }, 200);
    })
    .openapi(createLevelRoute, async (c) => {
      const { scaleId } = c.req.valid("param");
      const { name, beforeId } = c.req.valid("json");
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
        position,
      });
      return c.json(toLevel(level), 201);
    })
    .openapi(renameLevelRoute, async (c) => {
      const { levelId } = c.req.valid("param");
      const { name } = c.req.valid("json");
      const level = await levelToChange(db, levelId, principalOf(c).userId);
      await checkNameIsFree(db, level.scaleId, name, levelId);
      const renamed = await updateLevel(db, levelId, { name });
      if (renamed === undefined) {
        throw notFound("Level", levelId);
      }
      return c.json(toLevel(renamed), 200);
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
    .openapi(deleteLevelRoute, async (c) => {
      const { levelId } = c.req.valid("param");
      const { moveCardsTo } = c.req.valid("query");
      await db.transaction(async (tx) => {
        const level = await levelToChange(tx, levelId, principalOf(c).userId);
        if (moveCardsTo !== undefined) {
          const siblings = await listLevelPositions(tx, level.scaleId);
          if (moveCardsTo === levelId || !siblings.some(({ id }) => id === moveCardsTo)) {
            throw invalidField("moveCardsTo", BEFORE_ID_MESSAGE, "query");
          }
        }
        await replaceLevel(tx, level.kind, levelId, moveCardsTo ?? null);
        await deleteLevel(tx, levelId);
      });
      return c.body(null, 204);
    });
}
