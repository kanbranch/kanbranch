import { roleAllows, type WorkspaceAction } from "@kanbranch/core";
import type { Database } from "@kanbranch/db";
import { notFound, ProblemError } from "./problem";
import { findWorkspace, type MemberWorkspaceRow } from "./store/workspaces";

/** What a 403 says the role does not allow: "... does not allow you to <text>." */
const ACTION_TEXT: Record<WorkspaceAction, string> = {
  renameWorkspace: "rename it",
  deleteWorkspace: "delete it",
  manageMembers: "manage its members",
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
