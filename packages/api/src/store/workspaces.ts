import type { ColumnPreset, WorkspaceRole } from "@kanbranch/core";
import {
  agents,
  type Database,
  importedAuthors,
  users,
  workspaceMembers,
  workspaces,
} from "@kanbranch/db";
import { and, asc, count, eq, getTableColumns, inArray, or, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { singleRow } from "./rows";
import { insertDefaultScales } from "./scales";

export type WorkspaceRow = typeof workspaces.$inferSelect;

/** A workspace as one of its members sees it. */
export interface MemberWorkspaceRow extends WorkspaceRow {
  /** The member's role. */
  readonly role: WorkspaceRole;
}

/** Creates a workspace owned by `ownerId`, with the default levels, atomically. */
export async function insertWorkspace(
  db: Database,
  values: { name: string; ownerId: string },
): Promise<MemberWorkspaceRow> {
  return db.transaction(async (tx) => {
    const workspace = singleRow(
      await tx.insert(workspaces).values({ name: values.name }).returning(),
      "Workspace insert",
    );
    const member = singleRow(
      await tx
        .insert(workspaceMembers)
        .values({ workspaceId: workspace.id, userId: values.ownerId, role: "owner" })
        .returning(),
      "Workspace member insert",
    );
    await insertDefaultScales(tx, workspace.id);
    return { ...workspace, role: member.role };
  });
}

export async function countOwnedWorkspaces(db: Database, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.role, "owner")));
  return row?.total ?? 0;
}

const memberWorkspaceColumns = { ...getTableColumns(workspaces), role: workspaceMembers.role };

/** The workspaces `userId` is a member of, oldest first. Ids are UUIDv7, so id order is creation order. */
export async function listWorkspaces(db: Database, userId: string): Promise<MemberWorkspaceRow[]> {
  return db
    .select(memberWorkspaceColumns)
    .from(workspaces)
    .innerJoin(workspaceMembers, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaces.id));
}

/** The workspace, if `userId` is a member of it. */
export async function findWorkspace(
  db: Database,
  id: string,
  userId: string,
): Promise<MemberWorkspaceRow | undefined> {
  const [row] = await db
    .select(memberWorkspaceColumns)
    .from(workspaces)
    .innerJoin(workspaceMembers, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(and(eq(workspaces.id, id), eq(workspaceMembers.userId, userId)));
  return row;
}

/**
 * Locks the workspace row until the transaction ends, so membership changes run one at a
 * time. Without it, two owners could each demote the other and leave the workspace with none.
 */
export async function lockWorkspace(db: Database, id: string): Promise<void> {
  await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, id))
    .for("update");
}

/** Changes the workspace's own fields; `newBoardColumns` null brings back the default ones. */
export async function updateWorkspace(
  db: Database,
  id: string,
  changes: {
    name?: string | undefined;
    description?: string | undefined;
    newBoardColumns?: readonly ColumnPreset[] | null | undefined;
  },
): Promise<WorkspaceRow | undefined> {
  const [row] = await db.update(workspaces).set(changes).where(eq(workspaces.id, id)).returning();
  return row;
}

/**
 * Condition for queries on workspace tables: the row's workspace, in `workspaceId`, is one
 * `userId` is a member of.
 */
export function inWorkspacesOf(db: Database, workspaceId: PgColumn, userId: string): SQL {
  return inArray(
    workspaceId,
    db
      .select({ workspaceId: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.userId, userId)),
  );
}

/** Deletes the workspace with its members, agents and boards. False if it did not exist. */
export async function deleteWorkspace(db: Database, id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Agents' users and imported authors exist only for this workspace. Its cascades would leave
    // them behind.
    await tx
      .delete(users)
      .where(
        or(
          inArray(
            users.id,
            tx.select({ id: agents.userId }).from(agents).where(eq(agents.workspaceId, id)),
          ),
          inArray(
            users.id,
            tx
              .select({ id: importedAuthors.userId })
              .from(importedAuthors)
              .where(eq(importedAuthors.workspaceId, id)),
          ),
        ),
      );
    const deleted = await tx
      .delete(workspaces)
      .where(eq(workspaces.id, id))
      .returning({ id: workspaces.id });
    return deleted.length > 0;
  });
}
