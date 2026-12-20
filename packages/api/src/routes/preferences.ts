import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, notFound, ProblemError, problemContent } from "../problem";
import { jsonBody, jsonResponse, listOf, preferenceSchema, toPreference } from "../schemas";
import { findBoard } from "../store/boards";
import {
  countPreferences,
  hasPreference,
  listPreferences,
  type PreferenceOwner,
  setPreference,
} from "../store/preferences";
import { findWorkspace } from "../store/workspaces";

/** Far more than the app keeps, so a client can't fill the database through one account. */
export const MAX_PREFERENCES = 500;

const MAX_VALUE_LENGTH = 16 * 1024;

const tags = ["Preferences"];
const nameParam = z
  .string()
  .regex(
    /^[a-z][a-z0-9-]{0,62}$/,
    "Use lowercase letters, digits and dashes, starting with a letter.",
  )
  .openapi({ example: "board-order" });
const valueBody = jsonBody(
  z.strictObject({
    value: z.string().max(MAX_VALUE_LENGTH).openapi({
      description: "Text the client reads, often JSON, replacing the value it had.",
    }),
  }),
);
const setResponses = {
  200: jsonResponse("The preference as it is now.", preferenceSchema),
  400: problemContent("The name or the body is invalid."),
  409: problemContent(`The account already has ${MAX_PREFERENCES} preferences.`),
};

const listPreferencesRoute = createRoute({
  method: "get",
  path: "/preferences",
  tags,
  summary: "List the viewer's preferences",
  description: "Their account's own, and those about their workspaces and boards, by name.",
  responses: {
    200: jsonResponse("The viewer's preferences.", listOf(preferenceSchema)),
  },
});

const setAccountPreferenceRoute = createRoute({
  method: "put",
  path: "/preferences/{name}",
  tags,
  summary: "Set a preference of the viewer's account",
  description: "Such as the order of their workspaces.",
  request: { params: z.object({ name: nameParam }), body: valueBody },
  responses: setResponses,
});

const setWorkspacePreferenceRoute = createRoute({
  method: "put",
  path: "/workspaces/{workspaceId}/preferences/{name}",
  tags,
  summary: "Set the viewer's preference about a workspace",
  description: "Such as the order of its boards. It goes when the viewer leaves the workspace.",
  request: {
    params: z.object({ workspaceId: z.uuid(), name: nameParam }),
    body: valueBody,
  },
  responses: { ...setResponses, 404: problemContent("No such workspace.") },
});

const setBoardPreferenceRoute = createRoute({
  method: "put",
  path: "/boards/{boardId}/preferences/{name}",
  tags,
  summary: "Set the viewer's preference about a board",
  description:
    "Such as the widths of its columns. It goes when the board is deleted or the viewer leaves its workspace.",
  request: {
    params: z.object({ boardId: z.uuid(), name: nameParam }),
    body: valueBody,
  },
  responses: { ...setResponses, 404: problemContent("No such board.") },
});

/**
 * What people choose for how they see things, kept on their account so it follows them between
 * devices: their account's own, or about one of their workspaces or boards.
 */
export function preferenceRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  /**
   * Sets `owner`'s preference, refusing a new one past `MAX_PREFERENCES`.
   *
   * @throws ProblemError 409 when the account has as many preferences as it may.
   */
  async function setOwned(owner: PreferenceOwner, name: string, value: string) {
    return db.transaction(async (tx) => {
      if (
        !(await hasPreference(tx, owner, name)) &&
        (await countPreferences(tx, owner.userId)) >= MAX_PREFERENCES
      ) {
        throw new ProblemError(
          409,
          `An account keeps at most ${MAX_PREFERENCES} preferences, and this one has as many.`,
        );
      }
      return toPreference(await setPreference(tx, owner, name, value));
    });
  }

  return createRouter()
    .openapi(listPreferencesRoute, async (c) => {
      const rows = await listPreferences(db, principalOf(c).userId);
      return c.json({ items: rows.map(toPreference) }, 200);
    })
    .openapi(setAccountPreferenceRoute, async (c) => {
      const { name } = c.req.valid("param");
      const { value } = c.req.valid("json");
      const owner = { userId: principalOf(c).userId, workspaceId: null, boardId: null };
      return c.json(await setOwned(owner, name, value), 200);
    })
    .openapi(setWorkspacePreferenceRoute, async (c) => {
      const { workspaceId, name } = c.req.valid("param");
      const { value } = c.req.valid("json");
      const { userId } = principalOf(c);
      if ((await findWorkspace(db, workspaceId, userId)) === undefined) {
        throw notFound("Workspace", workspaceId);
      }
      return c.json(await setOwned({ userId, workspaceId, boardId: null }, name, value), 200);
    })
    .openapi(setBoardPreferenceRoute, async (c) => {
      const { boardId, name } = c.req.valid("param");
      const { value } = c.req.valid("json");
      const { userId } = principalOf(c);
      const board = await findBoard(db, boardId, userId);
      if (board === undefined) {
        throw notFound("Board", boardId);
      }
      const owner = { userId, workspaceId: board.workspaceId, boardId };
      return c.json(await setOwned(owner, name, value), 200);
    });
}
