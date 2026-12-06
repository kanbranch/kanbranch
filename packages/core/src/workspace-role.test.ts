import { describe, expect, it } from "vitest";
import { roleAllows, WORKSPACE_ROLES } from "./workspace-role";

describe("roleAllows", () => {
  it("lets owners and admins rename a workspace", () => {
    expect(WORKSPACE_ROLES.filter((role) => roleAllows(role, "renameWorkspace"))).toEqual([
      "owner",
      "admin",
    ]);
  });

  it("lets only owners delete a workspace", () => {
    expect(WORKSPACE_ROLES.filter((role) => roleAllows(role, "deleteWorkspace"))).toEqual([
      "owner",
    ]);
  });
});
