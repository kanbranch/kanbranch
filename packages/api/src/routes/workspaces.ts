import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, notFound, ProblemError, problemContent } from "../problem";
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
import { loadWorkspaceContents } from "../store/workspace-contents";
import {
  deleteWorkspace,
  insertWorkspace,
  listWorkspaces,
  updateWorkspace,
} from "../store/workspaces";
import { requireWorkspace } from "../workspace-access";
import { toWorkspaceExport, workspaceExportSchema } from "../workspace-export";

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

export function workspaceRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(createWorkspaceRoute, async (c) => {
      const { name } = c.req.valid("json");
      const principal = principalOf(c);
      if (principal.kind === "agent") {
        throw new ProblemError(
          403,
          "Agents work in the one workspace they were made in and can't create others.",
        );
      }
      const workspace = await insertWorkspace(db, { name, ownerId: principal.userId });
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
