import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, ProblemError, problemContent } from "../problem";
import {
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  jsonBody,
  jsonResponse,
  listOf,
  savedTreeFields,
  savedTreeSchema,
  toSavedTree,
} from "../schemas";
import { findBoard } from "../store/boards";
import type { PlaceOwner } from "../store/card-places";
import {
  deleteSavedTree,
  findSavedTree,
  hasSavedTreeNamed,
  insertSavedTree,
  listSavedTrees,
  type SavedTreeRow,
  updateSavedTree,
} from "../store/saved-trees";

/** Far more than people switch between, so a client can't fill the database with them. */
export const MAX_SAVED_TREES = 50;

const tags = ["Saved trees"];
const boardParams = z.object({ boardId: z.uuid() });
const savedTreeParams = z.object({ savedTreeId: z.uuid() });

const listSavedTreesRoute = createRoute({
  method: "get",
  path: "/boards/{boardId}/saved-trees",
  tags,
  summary: "List your saved arrangements of a board's tree",
  description: "By name, whatever its case. They are yours alone.",
  request: { params: boardParams },
  responses: {
    200: jsonResponse("Your arrangements of the board's tree.", listOf(savedTreeSchema)),
    404: problemContent("No such board."),
  },
});

const createSavedTreeRoute = createRoute({
  method: "post",
  path: "/boards/{boardId}/saved-trees",
  tags,
  summary: "Save an arrangement of a board's tree under a name",
  description:
    "It keeps where cards go and the groups around them. Saving one moves no card: place them with `PUT /boards/{boardId}/tree-spots`.",
  request: { params: boardParams, body: jsonBody(z.strictObject(savedTreeFields)) },
  responses: {
    201: jsonResponse("The new arrangement.", savedTreeSchema),
    400: problemContent("The body is invalid, or another of your arrangements has the name."),
    404: problemContent("No such board."),
    409: problemContent(
      `You already have ${MAX_SAVED_TREES} arrangements of this board, or another got the name at the same moment.`,
    ),
  },
});

const updateSavedTreeRoute = createRoute({
  method: "patch",
  path: "/saved-trees/{savedTreeId}",
  tags,
  summary: "Rename a saved arrangement or change what it holds",
  description: "`spots` and `groups` replace all of those it has.",
  request: {
    params: savedTreeParams,
    body: jsonBody(
      z
        .strictObject({
          name: savedTreeFields.name.optional(),
          spots: savedTreeFields.spots.optional(),
          groups: savedTreeFields.groups.optional(),
        })
        .refine(hasAnyField, EMPTY_PATCH_MESSAGE),
    ),
  },
  responses: {
    200: jsonResponse("The changed arrangement.", savedTreeSchema),
    400: problemContent("The body is invalid, or another of your arrangements has the name."),
    404: problemContent("No such arrangement of yours."),
    409: problemContent("Another arrangement got the name at the same moment."),
  },
});

const deleteSavedTreeRoute = createRoute({
  method: "delete",
  path: "/saved-trees/{savedTreeId}",
  tags,
  summary: "Delete a saved arrangement",
  description: "The board's cards stay where they are.",
  request: { params: savedTreeParams },
  responses: {
    204: { description: "The arrangement is gone." },
    404: problemContent("No such arrangement of yours."),
  },
});

/** The arrangements of a board's tree each person keeps under a name, for themselves. */
export function savedTreeRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  /** @throws ProblemError 404 when the arrangement doesn't exist or is someone else's. */
  async function savedTreeOf(savedTreeId: string, userId: string): Promise<SavedTreeRow> {
    const savedTree = await findSavedTree(db, savedTreeId, userId);
    if (savedTree === undefined) {
      throw notFound("Saved tree", savedTreeId);
    }
    return savedTree;
  }

  /** @throws ProblemError 400 when another of the owner's arrangements of the board has it. */
  async function checkNameIsFree(
    owner: PlaceOwner,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    if (await hasSavedTreeNamed(db, owner, name, exceptId)) {
      throw invalidField("name", `Another arrangement of this board is named ${name}.`);
    }
  }

  return createRouter()
    .openapi(listSavedTreesRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      const { userId } = principalOf(c);
      if ((await findBoard(db, boardId, userId)) === undefined) {
        throw notFound("Board", boardId);
      }
      const rows = await listSavedTrees(db, { userId, boardId });
      return c.json({ items: rows.map(toSavedTree) }, 200);
    })
    .openapi(createSavedTreeRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      const contents = c.req.valid("json");
      const { userId } = principalOf(c);
      const board = await findBoard(db, boardId, userId);
      if (board === undefined) {
        throw notFound("Board", boardId);
      }
      const owner = { userId, boardId };
      if ((await listSavedTrees(db, owner)).length >= MAX_SAVED_TREES) {
        throw new ProblemError(
          409,
          `A board keeps at most ${MAX_SAVED_TREES} of your arrangements, and this one has as many.`,
        );
      }
      await checkNameIsFree(owner, contents.name);
      const { workspaceId } = board;
      return c.json(
        toSavedTree(await insertSavedTree(db, { ...owner, workspaceId }, contents)),
        201,
      );
    })
    .openapi(updateSavedTreeRoute, async (c) => {
      const { savedTreeId } = c.req.valid("param");
      const changes = c.req.valid("json");
      const savedTree = await savedTreeOf(savedTreeId, principalOf(c).userId);
      if (changes.name !== undefined) {
        await checkNameIsFree(savedTree, changes.name, savedTreeId);
      }
      const updated = await updateSavedTree(db, savedTreeId, changes);
      if (updated === undefined) {
        throw notFound("Saved tree", savedTreeId);
      }
      return c.json(toSavedTree(updated), 200);
    })
    .openapi(deleteSavedTreeRoute, async (c) => {
      const { savedTreeId } = c.req.valid("param");
      await savedTreeOf(savedTreeId, principalOf(c).userId);
      if (!(await deleteSavedTree(db, savedTreeId))) {
        throw notFound("Saved tree", savedTreeId);
      }
      return c.body(null, 204);
    });
}
