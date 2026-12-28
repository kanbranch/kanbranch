import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import type { AuthSettings } from "../auth";
import { invitationMail } from "../auth-mails";
import type { Logger } from "../log";
import { type Mailer, sendInBackground } from "../mail";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, invalidField, notFound, ProblemError, problemContent } from "../problem";
import { RateLimit } from "../rate-limit";
import {
  invitationSchema,
  jsonBody,
  jsonResponse,
  listOf,
  memberSchema,
  toInvitation,
  toMember,
  workspaceRoleSchema,
} from "../schemas";
import { invitationCode } from "../sign-ups";
import { deleteApiTokensBy } from "../store/api-tokens";
import { findAuthors } from "../store/authors";
import {
  deleteInvitationsBy,
  forgetInvitation,
  INVITATION_DAYS,
  listInvitations,
  saveInvitation,
} from "../store/invitations";
import {
  countOwners,
  deleteMember,
  findMember,
  insertMember,
  listMembers,
  type MemberRow,
  updateMemberRole,
} from "../store/members";
import { findPersonByEmail, findUser, type UserRow } from "../store/users";
import { lockWorkspace } from "../store/workspaces";
import { assertCanManageRole, requireMemberManager, requireWorkspace } from "../workspace-access";

const tags = ["Members"];
const workspaceParams = z.object({ workspaceId: z.uuid() });
const memberParams = z.object({ workspaceId: z.uuid(), userId: z.uuid() });

/**
 * How many people someone may add in an hour. Every try counts, also a refused one: the answers
 * tell whether an address has an account.
 */
const ADDITIONS_PER_HOUR = 50;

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

const REVOKE_TOKENS_TEXT =
  "Whether to revoke the agent tokens they issued in this workspace too. Otherwise those keep working, for them as well if they kept one.";

const CANCEL_INVITATIONS_TEXT =
  "Whether to cancel the invitations they sent to this workspace too. Otherwise those keep letting people in, themselves as well if they invited an address of theirs.";

const addMemberRoute = createRoute({
  method: "post",
  path: "/workspaces/{workspaceId}/members",
  tags,
  summary: "Add someone to a workspace, or invite them",
  description: `Only people who are owners or admins, and only with a role up to their own. Someone whose account has confirmed the email becomes a member at once. Anyone else gets an email inviting them, and becomes one when they confirm it within ${INVITATION_DAYS} days; adding them again sends it again. Inviting takes a confirmed email. Each person makes at most ${ADDITIONS_PER_HOUR} such requests an hour, refused ones included.`,
  request: {
    params: workspaceParams,
    body: jsonBody(z.strictObject({ email: z.email(), role: workspaceRoleSchema })),
  },
  responses: {
    201: jsonResponse("The new member.", memberSchema),
    202: jsonResponse(
      "The invitation, as no account has confirmed the email yet.",
      invitationSchema,
    ),
    400: problemContent("The body is invalid, or nobody can get email at the address."),
    403: problemContent(
      "Your role does not allow giving this role, or you have to confirm your email to invite people without an account.",
    ),
    404: problemContent("No such workspace."),
    409: problemContent("The account is already a member, or too many people are invited."),
    429: problemContent("You tried to add too many people. Try again later."),
  },
});

const updateMemberRoute = createRoute({
  method: "patch",
  path: "/workspaces/{workspaceId}/members/{userId}",
  tags,
  summary: "Change a member's role",
  description:
    "Only people who are owners or admins, for members whose old and new roles are both up to their own. A workspace always keeps an owner.",
  request: {
    params: memberParams,
    body: jsonBody(
      z.strictObject({
        role: workspaceRoleSchema,
        revokeTokens: z.boolean().optional().openapi({ description: REVOKE_TOKENS_TEXT }),
        cancelInvitations: z.boolean().optional().openapi({ description: CANCEL_INVITATIONS_TEXT }),
      }),
    ),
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
    "Removing others takes a person who is an owner or admin, and admins can't remove owners. Anyone may leave. A workspace always keeps an owner.",
  request: {
    params: memberParams,
    query: z.object({
      revokeTokens: z
        .enum(["true", "false"])
        .optional()
        .openapi({ description: REVOKE_TOKENS_TEXT }),
      cancelInvitations: z
        .enum(["true", "false"])
        .optional()
        .openapi({ description: CANCEL_INVITATIONS_TEXT }),
    }),
  },
  responses: {
    204: { description: "The member is gone." },
    400: problemContent("The query is invalid."),
    403: problemContent("Your role does not allow removing this member."),
    404: problemContent("No such workspace or member."),
    409: problemContent("The workspace would have no owner left."),
  },
});

/** How many people a workspace may have invited at once. */
const MAX_INVITATIONS = 200;

export function memberRoutes({
  db,
  log,
  mailer,
  auth: { publicUrl, secret },
}: {
  db: Database;
  log: Logger;
  mailer: Mailer;
  /** Where invitations lead, and what signs their codes. */
  auth: Pick<AuthSettings, "publicUrl" | "secret">;
}): OpenAPIHono<AppEnv> {
  const additionLimit = new RateLimit({ limit: ADDITIONS_PER_HOUR, windowMs: 60 * 60 * 1000 });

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
      const principal = principalOf(c);
      const added = await db.transaction(async (tx) => {
        await lockWorkspace(tx, workspaceId);
        const workspace = await requireMemberManager(tx, workspaceId, principal);
        assertCanManageRole(workspace.role, role);
        if (!additionLimit.take(principal.userId)) {
          throw new ProblemError(
            429,
            `You tried to add ${ADDITIONS_PER_HOUR} people in the last hour, the most you may. Try again later.`,
          );
        }
        const user = await findPersonByEmail(tx, email);
        const existing =
          user === undefined ? undefined : await findMember(tx, workspaceId, user.id);
        if (existing !== undefined) {
          throw new ProblemError(
            409,
            `${existing.email} is already a member of workspace ${workspaceId}, as ${existing.role}.`,
          );
        }
        // Anyone can sign up with any address: only its owner may be added by it.
        if (user?.emailVerified) {
          await insertMember(tx, { workspaceId, userId: user.id, role });
          await forgetInvitation(tx, workspaceId, email);
          return { member: await memberOf(tx, workspaceId, user.id) };
        }
        // Agents' made-up addresses are there, and nobody gets email at any.
        if (email.toLowerCase().endsWith(".invalid")) {
          throw invalidField("email", "Nobody can get email at this address.");
        }
        const inviter = await inviterOf(tx, principal.userId);
        const open = await listInvitations(tx, workspaceId);
        const earlier = open.find((invitation) => invitation.email === email.toLowerCase());
        if (earlier !== undefined) {
          assertCanManageRole(workspace.role, earlier.role);
        } else if (open.length >= MAX_INVITATIONS) {
          throw new ProblemError(
            409,
            `${MAX_INVITATIONS} people are invited already, the most a workspace may have. Cancel some first.`,
          );
        }
        const invitation = await saveInvitation(tx, {
          workspaceId,
          email,
          role,
          createdBy: principal.userId,
        });
        return { invitation, inviter, workspaceName: workspace.name };
      });
      if (added.member !== undefined) {
        return c.json(toMember(added.member), 201);
      }
      const { invitation, inviter, workspaceName } = added;
      sendInBackground(
        mailer,
        log,
        invitationMail(
          {
            email: invitation.email,
            workspaceName,
            inviterEmail: inviter.email,
            days: INVITATION_DAYS,
            code: invitationCode(invitation.id, secret),
          },
          publicUrl,
        ),
      );
      const authors = await findAuthors(db, [inviter.id]);
      return c.json(toInvitation(invitation, authors), 202);
    })
    .openapi(updateMemberRoute, async (c) => {
      const { workspaceId, userId } = c.req.valid("param");
      const { role, revokeTokens, cancelInvitations } = c.req.valid("json");
      const member = await db.transaction(async (tx) => {
        await lockWorkspace(tx, workspaceId);
        const workspace = await requireMemberManager(tx, workspaceId, principalOf(c));
        const member = await memberOf(tx, workspaceId, userId);
        assertCanManageRole(workspace.role, member.role);
        assertCanManageRole(workspace.role, role);
        if (role !== "owner") {
          await assertOwnerRemains(tx, workspaceId, member);
        }
        await updateMemberRole(tx, workspaceId, userId, role);
        if (revokeTokens) {
          await deleteApiTokensBy(tx, workspaceId, userId);
        }
        if (cancelInvitations) {
          await deleteInvitationsBy(tx, workspaceId, userId);
        }
        return { ...member, role };
      });
      return c.json(toMember(member), 200);
    })
    .openapi(removeMemberRoute, async (c) => {
      const { workspaceId, userId } = c.req.valid("param");
      const { revokeTokens, cancelInvitations } = c.req.valid("query");
      const principal = principalOf(c);
      const leaving = userId === principal.userId;
      await db.transaction(async (tx) => {
        await lockWorkspace(tx, workspaceId);
        const workspace = leaving
          ? await requireWorkspace(tx, workspaceId, userId)
          : await requireMemberManager(tx, workspaceId, principal);
        const member = await memberOf(tx, workspaceId, userId);
        if (!leaving) {
          assertCanManageRole(workspace.role, member.role);
        }
        await assertOwnerRemains(tx, workspaceId, member);
        await deleteMember(tx, workspaceId, userId);
        if (revokeTokens === "true") {
          await deleteApiTokensBy(tx, workspaceId, userId);
        }
        if (cancelInvitations === "true") {
          await deleteInvitationsBy(tx, workspaceId, userId);
        }
      });
      return c.body(null, 204);
    });
}

/**
 * The account an invitation comes from. Its email has to be confirmed, so the server emails
 * strangers only for people it can tell apart.
 *
 * @throws ProblemError 403 when it isn't.
 */
async function inviterOf(db: Database, userId: string): Promise<UserRow> {
  const inviter = await findUser(db, userId);
  if (!inviter?.emailVerified) {
    throw new ProblemError(
      403,
      "Confirm your own email before you invite people: Settings can send you a new link.",
    );
  }
  return inviter;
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
