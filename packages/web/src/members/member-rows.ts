import type { Member, WorkspaceRole } from "@kanbranch/api-client";
import { assignableRoles, canManageRole } from "@kanbranch/core";

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

/** Who is looking at the member list, and with which role. */
export interface Viewer {
  readonly userId: string;
  readonly role: WorkspaceRole;
}

/** A member as the viewer sees them, with what the viewer may do about them. */
export interface MemberRow {
  readonly member: Member;
  readonly isViewer: boolean;
  /** The workspace's only owner, who can neither step down nor leave. */
  readonly isSoleOwner: boolean;
  /** Roles the viewer may switch this member to, theirs included; empty when they may not. */
  readonly roleChoices: readonly WorkspaceRole[];
  /** `leave` on the viewer's own row, `remove` on rows the viewer may remove. */
  readonly exit: "leave" | "remove" | undefined;
}

/**
 * The member list with the viewer's options on each row, mirroring the API's rules: managers
 * handle roles up to their own, anyone may leave, and a workspace keeps an owner.
 */
export function memberRows(members: readonly Member[], viewer: Viewer): MemberRow[] {
  const ownerCount = members.filter((member) => member.role === "owner").length;
  return members.map((member) => {
    const isViewer = member.userId === viewer.userId;
    const isSoleOwner = member.role === "owner" && ownerCount === 1;
    const canManage = canManageRole(viewer.role, member.role) && !isSoleOwner;
    return {
      member,
      isViewer,
      isSoleOwner,
      roleChoices: canManage ? assignableRoles(viewer.role) : [],
      exit: exitOf(isViewer, canManage, isSoleOwner),
    };
  });
}

function exitOf(isViewer: boolean, canManage: boolean, isSoleOwner: boolean): MemberRow["exit"] {
  if (isSoleOwner) {
    return undefined;
  }
  if (isViewer) {
    return "leave";
  }
  return canManage ? "remove" : undefined;
}
