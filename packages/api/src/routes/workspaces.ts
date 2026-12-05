import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { createRouter, notFound, problemContent } from "../problem";
import {
  jsonBody,
  jsonResponse,
  listOf,
  nameSchema,
  toWorkspace,
  workspaceSchema,
} from "../schemas";
import { findWorkspace, insertWorkspace, listWorkspaces } from "../store/workspaces";

const tags = ["Workspaces"];
const workspaceParams = z.object({ workspaceId: z.uuid() });

const createWorkspaceRoute = createRoute({
  method: "post",
  path: "/workspaces",
  tags,
  summary: "Create a workspace",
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
  summary: "List workspaces, oldest first",
  responses: {
    200: jsonResponse("All workspaces.", listOf(workspaceSchema)),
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

export function workspaceRoutes({ db }: { db: Database }): OpenAPIHono {
  return createRouter()
    .openapi(createWorkspaceRoute, async (c) => {
      const { name } = c.req.valid("json");
      return c.json(toWorkspace(await insertWorkspace(db, name)), 201);
    })
    .openapi(listWorkspacesRoute, async (c) => {
      const workspaces = await listWorkspaces(db);
      return c.json({ items: workspaces.map(toWorkspace) }, 200);
    })
    .openapi(getWorkspaceRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const workspace = await findWorkspace(db, workspaceId);
      if (workspace === undefined) {
        throw notFound("Workspace", workspaceId);
      }
      return c.json(toWorkspace(workspace), 200);
    });
}
