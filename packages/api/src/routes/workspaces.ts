import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { roleAllows, type WorkspaceAction } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, notFound, ProblemError, problemContent } from "../problem";
import {
  jsonBody,
  jsonResponse,
  listOf,
  nameSchema,
  toWorkspace,
  workspaceSchema,
} from "../schemas";
import {
  deleteWorkspace,
  findWorkspace,
  insertWorkspace,
  listWorkspaces,
  type MemberWorkspaceRow,
  updateWorkspace,
} from "../store/workspaces";

const tags = ["Workspaces"];
const workspaceParams = z.object({ workspaceId: z.uuid() });

const ACTION_TEXT: Record<WorkspaceAction, string> = {
  renameWorkspace: "rename",
  deleteWorkspace: "delete",
};

const createWorkspaceRoute = createRoute({
  method: "post",
  path: "/workspaces",
  tags,
  summary: "Create a workspace, with you as its owner",
  request: { body: jsonBody(z.strictObject({ name: nameSchema })) },
  responses: {
    201: jsonResponse("The new workspace.", workspaceSchema),
    400: problemContent("The body is invalid."),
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
  summary: "Rename a workspace",
  description: "Owners and admins only.",
  request: {
    params: workspaceParams,
    body: jsonBody(z.strictObject({ name: nameSchema })),
  },
  responses: {
    200: jsonResponse("The renamed workspace.", workspaceSchema),
    400: problemContent("The body is invalid."),
    403: problemContent("Your role does not allow renaming the workspace."),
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

export function workspaceRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  /** The workspace, if the user is a member whose role allows `action`. */
  async function workspaceFor(
    workspaceId: string,
    userId: string,
    action: WorkspaceAction,
  ): Promise<MemberWorkspaceRow> {
    const workspace = await findWorkspace(db, workspaceId, userId);
    if (workspace === undefined) {
      throw notFound("Workspace", workspaceId);
    }
    if (!roleAllows(workspace.role, action)) {
      throw new ProblemError(
        403,
        `Your role in workspace ${workspaceId}, ${workspace.role}, does not allow you to ${ACTION_TEXT[action]} it.`,
      );
    }
    return workspace;
  }

  return createRouter()
    .openapi(createWorkspaceRoute, async (c) => {
      const { name } = c.req.valid("json");
      const workspace = await insertWorkspace(db, { name, ownerId: principalOf(c).userId });
      return c.json(toWorkspace(workspace), 201);
    })
    .openapi(listWorkspacesRoute, async (c) => {
      const workspaces = await listWorkspaces(db, principalOf(c).userId);
      return c.json({ items: workspaces.map(toWorkspace) }, 200);
    })
    .openapi(getWorkspaceRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const workspace = await findWorkspace(db, workspaceId, principalOf(c).userId);
      if (workspace === undefined) {
        throw notFound("Workspace", workspaceId);
      }
      return c.json(toWorkspace(workspace), 200);
    })
    .openapi(updateWorkspaceRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const { role } = await workspaceFor(workspaceId, principalOf(c).userId, "renameWorkspace");
      const renamed = await updateWorkspace(db, workspaceId, c.req.valid("json"));
      if (renamed === undefined) {
        throw notFound("Workspace", workspaceId);
      }
      return c.json(toWorkspace({ ...renamed, role }), 200);
    })
    .openapi(deleteWorkspaceRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await workspaceFor(workspaceId, principalOf(c).userId, "deleteWorkspace");
      if (!(await deleteWorkspace(db, workspaceId))) {
        throw notFound("Workspace", workspaceId);
      }
      return c.body(null, 204);
    });
}
