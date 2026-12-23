/** A member's role in a workspace, from most to least powerful. */
export const WORKSPACE_ROLES = ["owner", "admin", "member"] as const;

export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

/** Roles an agent may hold. Owners are always people. */
export const AGENT_ROLES = ["admin", "member"] as const satisfies readonly WorkspaceRole[];

export type AgentRole = (typeof AGENT_ROLES)[number];

/** Workspace actions not every member may take, with the roles that may. */
const ALLOWED_ROLES = {
  /** Renaming it and changing its description. */
  editWorkspace: ["owner", "admin"],
  deleteWorkspace: ["owner"],
  /** Taking all of its data out in one file. */
  exportWorkspace: ["owner", "admin"],
  manageMembers: ["owner", "admin"],
  /** Adding, renaming, reordering and deleting the levels cards are rated with. */
  manageScales: ["owner", "admin"],
} as const satisfies Record<string, readonly WorkspaceRole[]>;

export type WorkspaceAction = keyof typeof ALLOWED_ROLES;

/** Whether a member with `role` may take `action`. Every member may use the boards. */
export function roleAllows(role: WorkspaceRole, action: WorkspaceAction): boolean {
  const allowed: readonly WorkspaceRole[] = ALLOWED_ROLES[action];
  return allowed.includes(role);
}

/**
 * Whether a member with `role` may add, change or remove a member holding `memberRole`, or
 * give someone that role. Managers only handle roles up to their own, so admins can't touch
 * owners. Leaving a workspace needs no permission.
 */
export function canManageRole(role: WorkspaceRole, memberRole: WorkspaceRole): boolean {
  return (
    roleAllows(role, "manageMembers") &&
    WORKSPACE_ROLES.indexOf(memberRole) >= WORKSPACE_ROLES.indexOf(role)
  );
}

/** The roles a member with `role` may give, from most to least powerful. */
export function assignableRoles(role: WorkspaceRole): WorkspaceRole[] {
  return WORKSPACE_ROLES.filter((candidate) => canManageRole(role, candidate));
}
