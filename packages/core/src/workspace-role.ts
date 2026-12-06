/** A member's role in a workspace, from most to least powerful. */
export const WORKSPACE_ROLES = ["owner", "admin", "member"] as const;

export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

/** Workspace actions not every member may take, with the roles that may. */
const ALLOWED_ROLES = {
  renameWorkspace: ["owner", "admin"],
  deleteWorkspace: ["owner"],
} as const satisfies Record<string, readonly WorkspaceRole[]>;

export type WorkspaceAction = keyof typeof ALLOWED_ROLES;

/** Whether a member with `role` may take `action`. Every member may use the boards. */
export function roleAllows(role: WorkspaceRole, action: WorkspaceAction): boolean {
  const allowed: readonly WorkspaceRole[] = ALLOWED_ROLES[action];
  return allowed.includes(role);
}
