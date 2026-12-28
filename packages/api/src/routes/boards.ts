import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { DEFAULT_BOARD_COLUMNS, guardedArray } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { changesAnything, valueChange, withoutUnchanged } from "../history";
import { assertRoomFor, DEFAULT_LIMITS, type Limits } from "../limits";
import { lockedCardsOf } from "../locks";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, notFound, problemContent } from "../problem";
import {
  boardDetailSchema,
  boardSchema,
  boardSummarySchema,
  cardTreeSpotSchema,
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  jsonBody,
  jsonResponse,
  listOf,
  lockPolicySchema,
  nameSchema,
  toBoard,
  toBoardDetail,
  toBoardSummary,
} from "../schemas";
import {
  deleteBoard,
  findBoard,
  insertBoard,
  listBoards,
  loadBoardContents,
  lockBoard,
  updateBoard,
} from "../store/boards";
import { setOwnTreeSpots } from "../store/card-places";
import { listCardContributors } from "../store/cards";
import { recordChange } from "../store/history";
import { listBoardScales } from "../store/scales";
import { listTags } from "../store/tags";
import { requireWorkspace } from "../workspace-access";

const tags = ["Boards"];
const workspaceParams = z.object({ workspaceId: z.uuid() });
const boardParams = z.object({ boardId: z.uuid() });

const createBoardRoute = createRoute({
  method: "post",
  path: "/workspaces/{workspaceId}/boards",
  tags,
  summary: "Create a board with the default columns",
  request: {
    params: workspaceParams,
    body: jsonBody(
      z.strictObject({
        name: nameSchema,
        lockPolicy: lockPolicySchema.optional().openapi({ description: "Defaults to `block`." }),
      }),
    ),
  },
  responses: {
    201: jsonResponse("The new board, with its columns.", boardDetailSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such workspace."),
    409: problemContent(
      `The workspace has ${DEFAULT_LIMITS.boards} boards, the most it may unless the server sets another limit.`,
    ),
  },
});

const listBoardsRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/boards",
  tags,
  summary: "List a workspace's boards, oldest first",
  request: { params: workspaceParams },
  responses: {
    200: jsonResponse(
      "The workspace's boards, without contents but with how much they hold.",
      listOf(boardSummarySchema),
    ),
    404: problemContent("No such workspace."),
  },
});

const getBoardRoute = createRoute({
  method: "get",
  path: "/boards/{boardId}",
  tags,
  summary: "Get a board with its columns, cards, dependencies and lock states",
  request: { params: boardParams },
  responses: {
    200: jsonResponse("The board and everything on it.", boardDetailSchema),
    404: problemContent("No such board."),
  },
});

const updateBoardRoute = createRoute({
  method: "patch",
  path: "/boards/{boardId}",
  tags,
  summary: "Rename a board or change its lock policy",
  request: {
    params: boardParams,
    body: jsonBody(
      z
        .strictObject({ name: nameSchema.optional(), lockPolicy: lockPolicySchema.optional() })
        .refine(hasAnyField, EMPTY_PATCH_MESSAGE),
    ),
  },
  responses: {
    200: jsonResponse("The updated board.", boardSchema),
    400: problemContent("The body is invalid."),
    404: problemContent("No such board."),
  },
});

const deleteBoardRoute = createRoute({
  method: "delete",
  path: "/boards/{boardId}",
  tags,
  summary: "Delete a board with all its columns, cards and dependencies",
  request: { params: boardParams },
  responses: {
    204: { description: "The board is gone." },
    404: problemContent("No such board."),
  },
});

const placeCardsRoute = createRoute({
  method: "put",
  path: "/boards/{boardId}/tree-spots",
  tags,
  summary: "Place cards in your tree view",
  description:
    "Cards not named keep their places. The places are yours alone: others' trees, and the cards' `updatedAt`, stay as they were. Once any card of a board has one, the web app's tree keeps every card where it is, instead of laying the board out again when it changes.",
  request: {
    params: boardParams,
    body: jsonBody(
      z.strictObject({
        spots: guardedArray(cardTreeSpotSchema)
          .min(1)
          .refine(
            (spots) => new Set(spots.map(({ cardId }) => cardId)).size === spots.length,
            "Must name each card once.",
          ),
      }),
    ),
  },
  responses: {
    200: jsonResponse(
      "The cards placed, without those that are no longer on the board.",
      listOf(cardTreeSpotSchema),
    ),
    400: problemContent("The body is invalid."),
    404: problemContent("No such board."),
  },
});

export function boardRoutes({ db, limits }: { db: Database; limits: Limits }): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(createBoardRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const { name, lockPolicy } = c.req.valid("json");
      const workspace = await requireWorkspace(db, workspaceId, principalOf(c).userId);
      assertRoomFor(limits, "boards", (await listBoards(db, workspaceId)).length);
      const { board, columns } = await insertBoard(db, {
        workspaceId,
        name,
        lockPolicy,
        columns: workspace.newBoardColumns ?? DEFAULT_BOARD_COLUMNS,
      });
      const contents = { columns, cards: [], dependencies: [], tagIdsByCard: new Map() };
      const [scales, tags] = await Promise.all([
        listBoardScales(db, board),
        listTags(db, workspaceId),
      ]);
      return c.json(
        toBoardDetail(board, { contents, locked: new Set(), scales, tags, contributors: [] }),
        201,
      );
    })
    .openapi(listBoardsRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await requireWorkspace(db, workspaceId, principalOf(c).userId);
      const boards = await listBoards(db, workspaceId);
      return c.json({ items: boards.map(toBoardSummary) }, 200);
    })
    .openapi(getBoardRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      const { userId } = principalOf(c);
      const board = await findBoard(db, boardId, userId);
      if (board === undefined) {
        throw notFound("Board", boardId);
      }
      const [contents, scales, tags, contributors] = await Promise.all([
        loadBoardContents(db, boardId, userId),
        listBoardScales(db, board),
        listTags(db, board.workspaceId),
        listCardContributors(db, boardId),
      ]);
      const locked = lockedCardsOf(contents);
      return c.json(toBoardDetail(board, { contents, locked, scales, tags, contributors }), 200);
    })
    .openapi(updateBoardRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      const { userId } = principalOf(c);
      const board = await db.transaction(async (tx) => {
        const found = await findBoard(tx, boardId, userId);
        const before = found && (await lockBoard(tx, found.id));
        const after = before && (await updateBoard(tx, boardId, c.req.valid("json")));
        if (before === undefined || after === undefined) {
          throw notFound("Board", boardId);
        }
        const edits = withoutUnchanged({
          name: valueChange(before.name, after.name),
          lockPolicy: valueChange(before.lockPolicy, after.lockPolicy),
        });
        if (changesAnything(edits)) {
          await recordChange(tx, after, userId, { kind: "boardEdited", ...edits });
        }
        return after;
      });
      return c.json(toBoard(board), 200);
    })
    .openapi(deleteBoardRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      if ((await findBoard(db, boardId, principalOf(c).userId)) === undefined) {
        throw notFound("Board", boardId);
      }
      if (!(await deleteBoard(db, boardId))) {
        throw notFound("Board", boardId);
      }
      return c.body(null, 204);
    })
    .openapi(placeCardsRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      const { spots } = c.req.valid("json");
      const { userId } = principalOf(c);
      if ((await findBoard(db, boardId, userId)) === undefined) {
        throw notFound("Board", boardId);
      }
      const placedIds = new Set(await setOwnTreeSpots(db, { userId, boardId }, spots));
      return c.json({ items: spots.filter(({ cardId }) => placedIds.has(cardId)) }, 200);
    });
}
