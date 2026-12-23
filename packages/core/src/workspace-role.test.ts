import { describe, expect, it } from "vitest";
import { assignableRoles, canManageRole, roleAllows, WORKSPACE_ROLES } from "./workspace-role";

describe("roleAllows", () => {
  it("lets owners and admins edit and export a workspace, manage its members and its levels", () => {
    for (const action of [
      "editWorkspace",
      "exportWorkspace",
      "manageMembers",
      "manageScales",
    ] as const) {
      expect(WORKSPACE_ROLES.filter((role) => roleAllows(role, action))).toEqual([
        "owner",
        "admin",
      ]);
    }
  });

  it("lets only owners delete a workspace", () => {
    expect(WORKSPACE_ROLES.filter((role) => roleAllows(role, "deleteWorkspace"))).toEqual([
      "owner",
    ]);
  });
});

describe("canManageRole", () => {
  it("lets owners manage every role", () => {
    expect(WORKSPACE_ROLES.filter((role) => canManageRole("owner", role))).toEqual([
      "owner",
      "admin",
      "member",
    ]);
  });

  it("lets admins manage admins and members, but not owners", () => {
    expect(canManageRole("admin", "owner")).toBe(false);
    expect(canManageRole("admin", "admin")).toBe(true);
    expect(canManageRole("admin", "member")).toBe(true);
  });

  it("lets members manage nobody", () => {
    expect(WORKSPACE_ROLES.some((role) => canManageRole("member", role))).toBe(false);
  });
});

describe("assignableRoles", () => {
  it("lists the roles a member may give", () => {
    expect(assignableRoles("owner")).toEqual(["owner", "admin", "member"]);
    expect(assignableRoles("admin")).toEqual(["admin", "member"]);
    expect(assignableRoles("member")).toEqual([]);
  });
});
