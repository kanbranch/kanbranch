import type { WorkspaceRole } from "@kanbranch/core";
import { type Database, users, workspaceMembers } from "@kanbranch/db";
import { and, asc, count, eq } from "drizzle-orm";
import { isPerson } from "./agents";
import { singleRow } from "./rows";

// Members here are people. Agents are members too, but have their own routes and store.

/** A workspace member with the account details others see. */
export interface MemberRow {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly role: WorkspaceRole;
  readonly createdAt: Date;
}

const memberColumns = {
  userId: workspaceMembers.userId,
  name: users.name,
  email: users.email,
  role: workspaceMembers.role,
  createdAt: workspaceMembers.createdAt,
};

/** The people in the workspace, in the order they joined. */
export async function listMembers(db: Database, workspaceId: string): Promise<MemberRow[]> {
  return db
    .select(memberColumns)
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), isPerson(db, workspaceMembers.userId)),
    )
    .orderBy(asc(workspaceMembers.id));
}

/** The member, unless they are not in the workspace or are an agent. */

export async function findMember(
  db: Database,
  workspaceId: string,
  userId: string,
): Promise<MemberRow | undefined> {
  const [row] = await db
    .select(memberColumns)
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        isPerson(db, workspaceMembers.userId),
      ),
    );
  return row;
}

export async function insertMember(
  db: Database,
  values: { workspaceId: string; userId: string; role: WorkspaceRole },
): Promise<void> {
  singleRow(
    await db.insert(workspaceMembers).values(values).returning({ id: workspaceMembers.id }),
    "Workspace member insert",
  );
}

/** False if the user is not a member. */
export async function updateMemberRole(
  db: Database,
  workspaceId: string,
  userId: string,
  role: WorkspaceRole,
): Promise<boolean> {
  const updated = await db
    .update(workspaceMembers)
    .set({ role })
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .returning({ id: workspaceMembers.id });
  return updated.length > 0;
}

/** False if the user was not a member. */
export async function deleteMember(
  db: Database,
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .returning({ id: workspaceMembers.id });
  return deleted.length > 0;
}

export async function countOwners(db: Database, workspaceId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, "owner")));
  return row?.total ?? 0;
}
