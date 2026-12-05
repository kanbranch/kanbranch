import { type Database, workspaces } from "@kanbranch/db";
import { asc, eq } from "drizzle-orm";
import { singleRow } from "./rows";

export type WorkspaceRow = typeof workspaces.$inferSelect;

export async function insertWorkspace(db: Database, name: string): Promise<WorkspaceRow> {
  return singleRow(await db.insert(workspaces).values({ name }).returning(), "Workspace insert");
}

/** Oldest first. Ids are UUIDv7, so id order is creation order. */
export async function listWorkspaces(db: Database): Promise<WorkspaceRow[]> {
  return db.select().from(workspaces).orderBy(asc(workspaces.id));
}

export async function findWorkspace(db: Database, id: string): Promise<WorkspaceRow | undefined> {
  const [row] = await db.select().from(workspaces).where(eq(workspaces.id, id));
  return row;
}
