import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { WorkspaceRole } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, notFound, problemContent } from "../problem";
import {
  invitationSchema,
  jsonBody,
  jsonResponse,
  listOf,
  toInvitation,
  workspaceRoleSchema,
} from "../schemas";
import {
  deleteInvitation,
  findInvitation,
  type InvitationRow,
  listInvitations,
  updateInvitationRole,
} from "../store/invitations";
import { lockWorkspace } from "../store/workspaces";
import { assertCanManageRole, requireWorkspace } from "../workspace-access";

const tags = ["Members"];
const workspaceParams = z.object({ workspaceId: z.uuid() });
const invitationParams = z.object({ workspaceId: z.uuid(), invitationId: z.uuid() });

const listInvitationsRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/invitations",
  tags,
  summary: "List who is invited to a workspace and hasn't joined yet",
  description:
    "Owners and admins only. Adding a member by an email no account has confirmed invites them.",
  request: { params: workspaceParams },
  responses: {
    200: jsonResponse("The invitations that still work, oldest first.", listOf(invitationSchema)),
    403: problemContent("Your role does not allow managing members."),
    404: problemContent("No such workspace."),
  },
});

const updateInvitationRoute = createRoute({
  method: "patch",
  path: "/workspaces/{workspaceId}/invitations/{invitationId}",
  tags,
  summary: "Change the role an invited person gets",
  description: "Owners and admins only, for roles up to their own.",
  request: {
    params: invitationParams,
    body: jsonBody(z.strictObject({ role: workspaceRoleSchema })),
  },
  responses: {
    200: jsonResponse("The invitation with its new role.", invitationSchema),
    400: problemContent("The body is invalid."),
    403: problemContent("Your role does not allow this change."),
    404: problemContent("No such workspace or invitation."),
  },
});

const deleteInvitationRoute = createRoute({
  method: "delete",
  path: "/workspaces/{workspaceId}/invitations/{invitationId}",
  tags,
  summary: "Cancel an invitation",
  description: "Owners and admins only, for roles up to their own.",
  request: { params: invitationParams },
  responses: {
    204: { description: "The invitation no longer lets anyone in." },
    403: problemContent("Your role does not allow canceling it."),
    404: problemContent("No such workspace or invitation."),
  },
});

export function invitationRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  /**
   * Runs `change` on an invitation the user may manage, while nobody joins or changes it.
   *
   * @throws ProblemError 404 when there is none, 403 when their role doesn't allow it.
   */
  function changeInvitation<Result>(
    { workspaceId, invitationId }: z.infer<typeof invitationParams>,
    userId: string,
    change: (tx: Database, invitation: InvitationRow, role: WorkspaceRole) => Promise<Result>,
  ): Promise<Result> {
    return db.transaction(async (tx) => {
      await lockWorkspace(tx, workspaceId);
      const { role } = await requireWorkspace(tx, workspaceId, userId, "manageMembers");
      const invitation = await findInvitation(tx, workspaceId, invitationId);
      if (invitation === undefined) {
        throw notFound("Invitation", invitationId);
      }
      assertCanManageRole(role, invitation.role);
      return change(tx, invitation, role);
    });
  }

  return createRouter()
    .openapi(listInvitationsRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await requireWorkspace(db, workspaceId, principalOf(c).userId, "manageMembers");
      const invitations = await listInvitations(db, workspaceId);
      return c.json({ items: invitations.map(toInvitation) }, 200);
    })
    .openapi(updateInvitationRoute, async (c) => {
      const { role } = c.req.valid("json");
      const updated = await changeInvitation(
        c.req.valid("param"),
        principalOf(c).userId,
        async (tx, invitation, managerRole) => {
          assertCanManageRole(managerRole, role);
          await updateInvitationRole(tx, invitation.id, role);
          return { ...invitation, role };
        },
      );
      return c.json(toInvitation(updated), 200);
    })
    .openapi(deleteInvitationRoute, async (c) => {
      await changeInvitation(c.req.valid("param"), principalOf(c).userId, (tx, { id }) =>
        deleteInvitation(tx, id),
      );
      return c.body(null, 204);
    });
}
