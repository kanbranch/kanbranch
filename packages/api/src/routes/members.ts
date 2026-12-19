import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, ProblemError, problemContent } from "../problem";
import {
  jsonBody,
  jsonResponse,
  listOf,
  memberSchema,
  toMember,
  workspaceRoleSchema,
} from "../schemas";
import {
  countOwners,
  deleteMember,
  findMember,
  insertMember,
  listMembers,
  type MemberRow,
  updateMemberRole,
} from "../store/members";
import { findPersonByEmail } from "../store/users";
import { lockWorkspace } from "../store/workspaces";
import { assertCanManageRole, requireWorkspace } from "../workspace-access";

const tags = ["Members"];
const workspaceParams = z.object({ workspaceId: z.uuid() });
const memberParams = z.object({ workspaceId: z.uuid(), userId: z.uuid() });

const listMembersRoute = createRoute({
  method: "get",
  path: "/workspaces/{workspaceId}/members",
  tags,
  summary: "List the people in a workspace, in the order they joined",
  description: "Agents are members too, but are listed and managed under `/agents`.",
  request: { params: workspaceParams },
  responses: {
    200: jsonResponse("The members.", listOf(memberSchema)),
    404: problemContent("No such workspace."),
  },
});

const addMemberRoute = createRoute({
  method: "post",
  path: "/workspaces/{workspaceId}/members",
  tags,
  summary: "Add someone with an account to a workspace",
  description: "Owners and admins only, and only with a role up to their own.",
  request: {
    params: workspaceParams,
    body: jsonBody(z.strictObject({ email: z.email(), role: workspaceRoleSchema })),
  },
  responses: {
    201: jsonResponse("The new member.", memberSchema),
    400: problemContent(
      "The body is invalid, or no account uses the email, or its owner hasn't confirmed it yet.",
    ),
    403: problemContent("Your role does not allow giving this role."),
    404: problemContent("No such workspace."),
    409: problemContent("The account is already a member."),
  },
});

const updateMemberRoute = createRoute({
  method: "patch",
  path: "/workspaces/{workspaceId}/members/{userId}",
  tags,
  summary: "Change a member's role",
  description:
    "Owners and admins only, for members whose old and new roles are both up to their own. A workspace always keeps an owner.",
  request: {
    params: memberParams,
    body: jsonBody(z.strictObject({ role: workspaceRoleSchema })),
  },
  responses: {
    200: jsonResponse("The member with their new role.", memberSchema),
    400: problemContent("The body is invalid."),
    403: problemContent("Your role does not allow this change."),
    404: problemContent("No such workspace or member."),
    409: problemContent("The workspace would have no owner left."),
  },
});

const removeMemberRoute = createRoute({
  method: "delete",
  path: "/workspaces/{workspaceId}/members/{userId}",
  tags,
  summary: "Remove a member, or leave with your own user id",
  description:
    "Removing others takes an owner or admin, and admins can't remove owners. Anyone may leave. A workspace always keeps an owner.",
  request: { params: memberParams },
  responses: {
    204: { description: "The member is gone." },
    403: problemContent("Your role does not allow removing this member."),
    404: problemContent("No such workspace or member."),
    409: problemContent("The workspace would have no owner left."),
  },
});

export function memberRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  return createRouter()
    .openapi(listMembersRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      await requireWorkspace(db, workspaceId, principalOf(c).userId);
      const members = await listMembers(db, workspaceId);
      return c.json({ items: members.map(toMember) }, 200);
    })
    .openapi(addMemberRoute, async (c) => {
      const { workspaceId } = c.req.valid("param");
      const { email, role } = c.req.valid("json");
      const member = await db.transaction(async (tx) => {
        await lockWorkspace(tx, workspaceId);
        const workspace = await requireWorkspace(
          tx,
          workspaceId,
          principalOf(c).userId,
          "manageMembers",
        );
        assertCanManageRole(workspace.role, role);
        const user = await findPersonByEmail(tx, email);
        if (user === undefined) {
          throw invalidField("email", "No account uses this email. They need to sign up first.");
        }
        // Anyone can sign up with any address: only its owner may be added by it.
        if (!user.emailVerified) {
          throw invalidField(
            "email",
            `${user.email} isn't confirmed yet. You can add them once they open the link KanBranch emailed them; they can ask for a new one in their settings.`,
          );
        }
        const existing = await findMember(tx, workspaceId, user.id);
        if (existing !== undefined) {
          throw new ProblemError(
            409,
            `${existing.email} is already a member of workspace ${workspaceId}, as ${existing.role}.`,
          );
        }
        await insertMember(tx, { workspaceId, userId: user.id, role });
        return memberOf(tx, workspaceId, user.id);
      });
      return c.json(toMember(member), 201);
    })
    .openapi(updateMemberRoute, async (c) => {
      const { workspaceId, userId } = c.req.valid("param");
      const { role } = c.req.valid("json");
      const member = await db.transaction(async (tx) => {
        await lockWorkspace(tx, workspaceId);
        const workspace = await requireWorkspace(
          tx,
          workspaceId,
          principalOf(c).userId,
          "manageMembers",
        );
        const member = await memberOf(tx, workspaceId, userId);
        assertCanManageRole(workspace.role, member.role);
        assertCanManageRole(workspace.role, role);
        if (role !== "owner") {
          await assertOwnerRemains(tx, workspaceId, member);
        }
        await updateMemberRole(tx, workspaceId, userId, role);
        return { ...member, role };
      });
      return c.json(toMember(member), 200);
    })
    .openapi(removeMemberRoute, async (c) => {
      const { workspaceId, userId } = c.req.valid("param");
      const actorId = principalOf(c).userId;
      const leaving = userId === actorId;
      await db.transaction(async (tx) => {
        await lockWorkspace(tx, workspaceId);
        const workspace = await requireWorkspace(
          tx,
          workspaceId,
          actorId,
          leaving ? undefined : "manageMembers",
        );
        const member = await memberOf(tx, workspaceId, userId);
        if (!leaving) {
          assertCanManageRole(workspace.role, member.role);
        }
        await assertOwnerRemains(tx, workspaceId, member);
        await deleteMember(tx, workspaceId, userId);
      });
      return c.body(null, 204);
    });
}

/** @throws ProblemError 404 when the user is not a member of the workspace. */
async function memberOf(db: Database, workspaceId: string, userId: string): Promise<MemberRow> {
  const member = await findMember(db, workspaceId, userId);
  if (member === undefined) {
    throw notFound("Member", userId);
  }
  return member;
}

/**
 * Call before `member` stops being an owner, under `lockWorkspace`.
 *
 * @throws ProblemError 409 when they are the workspace's last owner.
 */
async function assertOwnerRemains(
  db: Database,
  workspaceId: string,
  member: MemberRow,
): Promise<void> {
  if (member.role === "owner" && (await countOwners(db, workspaceId)) <= 1) {
    throw new ProblemError(
      409,
      `${member.email} is the last owner of workspace ${workspaceId}. Make someone else an owner first, or delete the workspace.`,
    );
  }
}
