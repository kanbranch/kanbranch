import {
  assignableRoles,
  canManageRole,
  roleAllows,
  type WorkspaceAction,
  type WorkspaceRole,
} from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import type { Principal } from "./principal";
import { notFound, ProblemError } from "./problem";
import { findWorkspace, type MemberWorkspaceRow } from "./store/workspaces";

/** What a 403 says the role does not allow: "... does not allow you to <text>." */
const ACTION_TEXT: Record<WorkspaceAction, string> = {
  editWorkspace: "change it",
  deleteWorkspace: "delete it",
  exportWorkspace: "export it",
  manageMembers: "manage its members",
  manageScales: "change its levels",
};

/**
 * The workspace with the user's role in it, for handlers that act on it.
 *
 * @param action When given, the user's role must allow it.
 * @throws ProblemError 404 when the workspace does not exist or the user is not a member,
 *   403 when their role does not allow `action`.
 */
export async function requireWorkspace(
  db: Database,
  workspaceId: string,
  userId: string,
  action?: WorkspaceAction,
): Promise<MemberWorkspaceRow> {
  const workspace = await findWorkspace(db, workspaceId, userId);
  if (workspace === undefined) {
    throw notFound("Workspace", workspaceId);
  }
  if (action !== undefined && !roleAllows(workspace.role, action)) {
    throw new ProblemError(
      403,
      `Your role in workspace ${workspaceId}, ${workspace.role}, does not allow you to ${ACTION_TEXT[action]}.`,
    );
  }
  return workspace;
}

/**
 * The workspace, for handlers that change who gets into it: its members, invitations, agents and
 * tokens. People only, whatever an agent's role, as whoever holds an agent's token could
 * otherwise let themselves back in after they were removed.
 *
 * @throws ProblemError 404 when the workspace does not exist or the principal is not in it, 403
 *   for agents and roles that don't manage members.
 */
export async function requireMemberManager(
  db: Database,
  workspaceId: string,
  { userId, kind }: Principal,
): Promise<MemberWorkspaceRow> {
  const workspace = await requireWorkspace(db, workspaceId, userId, "manageMembers");
  if (kind === "agent") {
    throw new ProblemError(403, "Only people manage a workspace's members and agents, not agents.");
  }
  return workspace;
}

/** @throws ProblemError 403 when `role` may not give `memberRole` or handle a member holding it. */
export function assertCanManageRole(role: WorkspaceRole, memberRole: WorkspaceRole): void {
  if (!canManageRole(role, memberRole)) {
    throw new ProblemError(
      403,
      `As ${role}, you can only give and manage these roles: ${assignableRoles(role).join(", ")}.`,
    );
  }
}
