import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import type { MiddlewareHandler } from "hono";
import { assertRoomFor, DEFAULT_LIMITS, type Limits } from "../limits";
import { type AppEnv, type Principal, principalOf } from "../principal";
import { createRouter, notFound, ProblemError, problemContent } from "../problem";
import { RateLimit } from "../rate-limit";
import {
  descriptionSchema,
  EMPTY_PATCH_MESSAGE,
  hasAnyField,
  jsonBody,
  jsonResponse,
  listOf,
  nameSchema,
  newBoardColumnsSchema,
  toWorkspace,
  workspaceSchema,
} from "../schemas";
import { findUser } from "../store/users";
import { loadWorkspaceContents } from "../store/workspace-contents";
import { importWorkspace } from "../store/workspace-import";
import {
  countOwnedWorkspaces,
  deleteWorkspace,
  findWorkspace,
  insertWorkspace,
  listWorkspaces,
  updateWorkspace,
} from "../store/workspaces";
import { requireWorkspace } from "../workspace-access";
import { toWorkspaceExport, workspaceExportSchema } from "../workspace-export";
import { importIssues } from "../workspace-import";

const tags = ["Workspaces"];
const workspaceParams = z.object({ workspaceId: z.uuid() });

const createWorkspaceRoute = createRoute({
  method: "post",
  path: "/workspaces",
  tags,
  summary: "Create a workspace, with you as its owner",
  description: "People only: agents work in the one workspace they were made in.",
  request: { body: jsonBody(z.strictObject({ name: nameSchema })) },
  responses: {
    201: jsonResponse("The new workspace.", workspaceSchema),
    400: problemContent("The body is invalid."),
    403: problemContent("Agents can't create workspaces."),
    409: problemContent(
      `You own ${DEFAULT_LIMITS.workspaces} workspaces, the most a person may unless the server sets another limit.`,
    ),
  },
});

/** Relative to the API's prefix. Its bodies have a limit of their own, set in `createApp`. */
export const IMPORT_PATH = "/workspaces/import";

const IMPORTS_PER_HOUR = 20;

const importWorkspaceRoute = createRoute({
  method: "post",
  path: IMPORT_PATH,
  tags,
  summary: "Make a workspace from an exported one, with you as its owner",
  description: `Always a new workspace, saved whole or not at all. Cards keep their numbers. People and agents it names show as authors of what they did, by name only: they are not members, nor linked to accounts here. People with a confirmed email only, one at a time and at most ${IMPORTS_PER_HOUR} an hour.`,
  request: { body: jsonBody(workspaceExportSchema) },
  responses: {
    201: jsonResponse("The new workspace.", workspaceSchema),
    400: problemContent("It is not an exported workspace, or its parts don't fit together."),
    403: problemContent("Agents can't create workspaces, and your email has to be confirmed."),
    409: problemContent(
      `You own ${DEFAULT_LIMITS.workspaces} workspaces, the most a person may unless the server sets another limit.`,
    ),
    413: problemContent("The body is too big."),
    429: problemContent("You are importing another workspace, or imported too many lately."),
  },
});

const listWorkspacesRoute = createRoute({
  method: "get",
  path: "/workspaces",
  tags,
  summary: "List your workspaces, oldest first",
  responses: {
    200: jsonResponse("The workspaces you are a member of.", listOf(workspaceSchema)),
  },
});

const getWorkspaceRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}",
  tags,
  summary: "Get a workspace",
  request: { params: workspaceParams },
  responses: {
    200: jsonResponse("The workspace.", workspaceSchema),
    404: problemContent("No such workspace."),
  },
});

const updateWorkspaceRoute = createRoute({
  method: "patch",
  path: "/workspaces/{workspaceId}",
  tags,
  summary: "Change a workspace's name, description or the columns its new boards start with",
  description: "Owners and admins only.",
  request: {
    params: workspaceParams,
    body: jsonBody(
      z
        .strictObject({
          name: nameSchema.optional(),
          description: descriptionSchema.optional(),
          newBoardColumns: newBoardColumnsSchema.optional(),
        })
        .refine(hasAnyField, EMPTY_PATCH_MESSAGE),
    ),
  },
  responses: {
    200: jsonResponse("The changed workspace.", workspaceSchema),
    400: problemContent("The body is invalid."),
    403: problemContent("Your role does not allow changing the workspace."),
    404: problemContent("No such workspace."),
  },
});

const exportWorkspaceRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/export",
  tags,
  summary: "Export a workspace with all its boards",
  description:
    "Everything the workspace holds, history included, in one document to keep or use elsewhere. Owners and admins only.",
  request: { params: workspaceParams },
  responses: {
    200: jsonResponse("The workspace's data.", workspaceExportSchema),
    403: problemContent("Your role does not allow exporting the workspace."),
    404: problemContent("No such workspace."),
  },
});

const deleteWorkspaceRoute = createRoute({
  method: "delete",
  path: "/workspaces/{workspaceId}",
  tags,
  summary: "Delete a workspace with all its boards",
  description: "Owners only.",
  request: { params: workspaceParams },
  responses: {
    204: { description: "The workspace is gone." },
    403: problemContent("Your role does not allow deleting the workspace."),
    404: problemContent("No such workspace."),
  },
});

/**
 * Lets a request to import a workspace through only when its sender may make one now. It goes
 * before the body is read: reading and checking such big ones is the most work a request can ask
 * of the server.
 *
 * @throws ProblemError 403 for agents and people whose email isn't confirmed, 409 for those who own
 *   as many workspaces as they may, 429 for those who
 *   have an import in progress or made too many in the last hour, failed ones included.
 */
export function importGuard({
  db,
  limits,
}: {
  db: Database;
  limits: Limits;
}): MiddlewareHandler<AppEnv> {
  const limit = new RateLimit({ limit: IMPORTS_PER_HOUR, windowMs: 60 * 60 * 1000 });
  const importing = new Set<string>();

  return async (c, next) => {
    const userId = newOwner(principalOf(c));
    const user = await findUser(db, userId);
    if (!user?.emailVerified) {
      throw new ProblemError(
        403,
        "Confirm your email before you import a workspace: Settings can send you a new link.",
      );
    }
    assertRoomFor(limits, "workspaces", await countOwnedWorkspaces(db, userId));
    if (importing.has(userId)) {
      throw new ProblemError(429, "You are importing a workspace already. Wait until it is done.");
    }
    if (!limit.take(userId)) {
      throw new ProblemError(
        429,
        `You imported ${IMPORTS_PER_HOUR} workspaces in the last hour. Try again later.`,
      );
    }
    importing.add(userId);
    try {
      await next();
    } finally {
      importing.delete(userId);
    }
  };
}

export function workspaceRoutes({
  db,
  limits,
}: {
  db: Database;
  limits: Limits;
}): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(createWorkspaceRoute, async (c) => {
      const { name } = c.req.valid("json");
      const ownerId = newOwner(principalOf(c));
      assertRoomFor(limits, "workspaces", await countOwnedWorkspaces(db, ownerId));
      const workspace = await insertWorkspace(db, { name, ownerId });
      return c.json(toWorkspace(workspace), 201);
    })
    .openapi(importWorkspaceRoute, async (c) => {
      const file = c.req.valid("json");
      const ownerId = newOwner(principalOf(c));
      const issues = importIssues(file, limits);
      if (issues.length > 0) {
        throw new ProblemError(400, "The exported workspace's parts don't fit together.", {
          issues,
        });
      }
      const workspaceId = await importWorkspace(db, file, ownerId);
      const workspace = await findWorkspace(db, workspaceId, ownerId);
      if (workspace === undefined) {
        throw notFound("Workspace", workspaceId);
      }
      return c.json(toWorkspace(workspace), 201);
    })
    .openapi(listWorkspacesRoute, async (c) => {
      const workspaces = await listWorkspaces(db, principalOf(c).userId);
      return c.json({ items: workspaces.map(toWorkspace) }, 200);
    })
    .openapi(getWorkspaceRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const workspace = await requireWorkspace(db, workspaceId, principalOf(c).userId);
      return c.json(toWorkspace(workspace), 200);
    })
    .openapi(updateWorkspaceRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const { role } = await requireWorkspace(
        db,
        workspaceId,
        principalOf(c).userId,
        "editWorkspace",
      );
      const changed = await updateWorkspace(db, workspaceId, c.req.valid("json"));
      if (changed === undefined) {
        throw notFound("Workspace", workspaceId);
      }
      return c.json(toWorkspace({ ...changed, role }), 200);
    })
    .openapi(exportWorkspaceRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await requireWorkspace(db, workspaceId, principalOf(c).userId, "exportWorkspace");
      const contents = await loadWorkspaceContents(db, workspaceId);
      if (contents === undefined) {
        throw notFound("Workspace", workspaceId);
      }
      return c.json(toWorkspaceExport(contents, new Date()), 200);
    })
    .openapi(deleteWorkspaceRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await requireWorkspace(db, workspaceId, principalOf(c).userId, "deleteWorkspace");
      if (!(await deleteWorkspace(db, workspaceId))) {
        throw notFound("Workspace", workspaceId);
      }
      return c.body(null, 204);
    });
}

/**
 * The id of the person a new workspace is to belong to.
 *
 * @throws ProblemError 403 for agents, which work in one workspace.
 */
function newOwner(principal: Principal): string {
  if (principal.kind === "agent") {
    throw new ProblemError(
      403,
      "Agents work in the one workspace they were made in and can't create others.",
    );
  }
  return principal.userId;
}
