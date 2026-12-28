import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { nextTagColor } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { assertRoomFor, DEFAULT_LIMITS, type Limits } from "../limits";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, problemContent } from "../problem";
import {
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  jsonBody,
  jsonResponse,
  levelColorSchema,
  listOf,
  tagNameSchema,
  tagSchema,
  toTag,
} from "../schemas";
import { lockWorkspaceBoards } from "../store/boards";
import { recordChange } from "../store/history";
import {
  countTaggedCards,
  deleteTag,
  findTag,
  hasTagNamed,
  insertTag,
  listTags,
  type TagRow,
  updateTag,
} from "../store/tags";
import { requireWorkspace } from "../workspace-access";

const tags = ["Tags"];
const workspaceParams = z.object({ workspaceId: z.uuid() });
const tagParams = z.object({ tagId: z.uuid() });

const listTagsRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/tags",
  tags,
  summary: "List a workspace's tags",
  description: "By name, whatever its case. Every board of the workspace shares them.",
  request: { params: workspaceParams },
  responses: {
    200: jsonResponse("The workspace's tags.", listOf(tagSchema)),
    404: problemContent("No such workspace."),
  },
});

const createTagRoute = createRoute({
  method: "post",
  path: "/workspaces/{workspaceId}/tags",
  tags,
  summary: "Make a tag",
  description: "Any member may. Cards get it through their `tagIds`.",
  request: {
    params: workspaceParams,
    body: jsonBody(
      z.strictObject({
        name: tagNameSchema,
        color: levelColorSchema.optional().openapi({
          description:
            "Left out, the first color but gray that the fewest of the workspace's tags have.",
        }),
      }),
    ),
  },
  responses: {
    201: jsonResponse("The new tag.", tagSchema),
    400: problemContent("The body is invalid, or another tag has the name."),
    404: problemContent("No such workspace."),
    409: problemContent(
      `Another tag got the name at the same moment, or the workspace has ${DEFAULT_LIMITS.tags} tags, the most it may unless the server sets another limit.`,
    ),
  },
});

const updateTagRoute = createRoute({
  method: "patch",
  path: "/tags/{tagId}",
  tags,
  summary: "Rename a tag or change its color",
  description: "Any member may. Its cards keep it.",
  request: {
    params: tagParams,
    body: jsonBody(
      z
        .strictObject({ name: tagNameSchema.optional(), color: levelColorSchema.optional() })
        .refine(hasAnyField, EMPTY_PATCH_MESSAGE),
    ),
  },
  responses: {
    200: jsonResponse("The changed tag.", tagSchema),
    400: problemContent("The body is invalid, or another tag has the name."),
    404: problemContent("No such tag."),
    409: problemContent("Another tag got the name at the same moment."),
  },
});

const deleteTagRoute = createRoute({
  method: "delete",
  path: "/tags/{tagId}",
  tags,
  summary: "Delete a tag",
  description:
    "Any member may. The cards that had it lose it, which their boards' histories record.",
  request: { params: tagParams },
  responses: {
    204: { description: "The tag is gone." },
    404: problemContent("No such tag."),
  },
});

export function tagRoutes({ db, limits }: { db: Database; limits: Limits }): OpenAPIHono<AppEnv> {
  /** @throws ProblemError 404 when the tag doesn't exist or is in another workspace. */
  async function tagOf(tx: Database, tagId: string, userId: string): Promise<TagRow> {
    const tag = await findTag(tx, tagId, userId);
    if (tag === undefined) {
      throw notFound("Tag", tagId);
    }
    return tag;
  }

  async function checkNameIsFree(
    workspaceId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    if (await hasTagNamed(db, workspaceId, name, exceptId)) {
      throw invalidField("name", `Another tag of this workspace is named ${name}.`);
    }
  }

  return createRouter()
    .openapi(listTagsRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await requireWorkspace(db, workspaceId, principalOf(c).userId);
      const rows = await listTags(db, workspaceId);
      return c.json({ items: rows.map(toTag) }, 200);
    })
    .openapi(createTagRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const { name, color } = c.req.valid("json");
      await requireWorkspace(db, workspaceId, principalOf(c).userId);
      await checkNameIsFree(workspaceId, name);
      const others = await listTags(db, workspaceId);
      assertRoomFor(limits, "tags", others.length);
      const chosen = color ?? nextTagColor(others.map((tag) => tag.color));
      const tag = await insertTag(db, { workspaceId, name, color: chosen });
      return c.json(toTag(tag), 201);
    })
    .openapi(updateTagRoute, async (c) => {
      const { tagId } = c.req.valid("param");
      const changes = c.req.valid("json");
      const tag = await tagOf(db, tagId, principalOf(c).userId);
      if (changes.name !== undefined) {
        await checkNameIsFree(tag.workspaceId, changes.name, tagId);
      }
      const updated = await updateTag(db, tagId, changes);
      if (updated === undefined) {
        throw notFound("Tag", tagId);
      }
      return c.json(toTag(updated), 200);
    })
    .openapi(deleteTagRoute, async (c) => {
      const { tagId } = c.req.valid("param");
      const { userId } = principalOf(c);
      await db.transaction(async (tx) => {
        const { workspaceId } = await tagOf(tx, tagId, userId);
        await lockWorkspaceBoards(tx, workspaceId);
        // Again, as it may have been renamed or deleted while this waited.
        const tag = await tagOf(tx, tagId, userId);
        const cardCounts = await countTaggedCards(tx, tagId);
        if (!(await deleteTag(tx, tagId))) {
          throw notFound("Tag", tagId);
        }
        for (const [boardId, cardCount] of cardCounts) {
          await recordChange(tx, { id: boardId, workspaceId }, userId, {
            kind: "tagDeleted",
            tag: tag.name,
            cardCount,
          });
        }
      });
      return c.body(null, 204);
    });
}
