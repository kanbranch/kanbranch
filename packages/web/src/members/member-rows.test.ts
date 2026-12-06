import type { Member, WorkspaceRole } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { memberRows, type Viewer } from "./member-rows";

function member(name: string, role: WorkspaceRole): Member {
  return {
    userId: name,
    name,
    email: `${name}@example.com`,
    role,
    joinedAt: "2026-12-06T00:00:00.000Z",
  };
}

const ada = member("ada", "owner");
const bob = member("bob", "admin");
const cy = member("cy", "member");

/** Each row as `name: choices / exit`, for compact expectations. */
function summary(members: Member[], viewer: Viewer): string[] {
  return memberRows(members, viewer).map(
    (row) => `${row.member.name}: ${row.roleChoices.join(",") || "-"} / ${row.exit ?? "-"}`,
  );
}

describe("memberRows", () => {
  it("lets an owner manage everyone but themselves as the sole owner", () => {
    expect(summary([ada, bob, cy], { userId: "ada", role: "owner" })).toEqual([
      "ada: - / -",
      "bob: owner,admin,member / remove",
      "cy: owner,admin,member / remove",
    ]);
  });

  it("lets an owner step down or leave once there is another owner", () => {
    const rows = memberRows([ada, member("dee", "owner")], { userId: "ada", role: "owner" });
    expect(rows[0]).toMatchObject({ isViewer: true, isSoleOwner: false, exit: "leave" });
    expect(rows[0]?.roleChoices).toEqual(["owner", "admin", "member"]);
  });

  it("lets an admin manage admins and members, but not owners", () => {
    expect(summary([ada, bob, cy], { userId: "bob", role: "admin" })).toEqual([
      "ada: - / -",
      "bob: admin,member / leave",
      "cy: admin,member / remove",
    ]);
  });

  it("lets a member only leave", () => {
    expect(summary([ada, bob, cy], { userId: "cy", role: "member" })).toEqual([
      "ada: - / -",
      "bob: - / -",
      "cy: - / leave",
    ]);
  });
});
