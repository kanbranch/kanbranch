import type { Dependency } from "@kanbranch/core";
import { type Database, dependencies } from "@kanbranch/db";
import { and, asc, eq } from "drizzle-orm";

/** Oldest first. */
export async function listDependencies(db: Database, boardId: string): Promise<Dependency[]> {
  return db
    .select({ prerequisite: dependencies.prerequisiteId, dependent: dependencies.dependentId })
    .from(dependencies)
    .where(eq(dependencies.boardId, boardId))
    .orderBy(
      asc(dependencies.createdAt),
      asc(dependencies.prerequisiteId),
      asc(dependencies.dependentId),
    );
}

/** @returns True if inserted, false if the dependency already existed. */
export async function insertDependency(
  db: Database,
  values: { workspaceId: string; boardId: string; prerequisiteId: string; dependentId: string },
): Promise<boolean> {
  const inserted = await db
    .insert(dependencies)
    .values(values)
    .onConflictDoNothing()
    .returning({ prerequisiteId: dependencies.prerequisiteId });
  return inserted.length > 0;
}

/** @returns False if the dependency did not exist. */
export async function deleteDependency(db: Database, dependency: Dependency): Promise<boolean> {
  const deleted = await db
    .delete(dependencies)
    .where(
      and(
        eq(dependencies.prerequisiteId, dependency.prerequisite),
        eq(dependencies.dependentId, dependency.dependent),
      ),
    )
    .returning({ prerequisiteId: dependencies.prerequisiteId });
  return deleted.length > 0;
}

/** Cards that require `cardId`. */
export async function listDependentIds(db: Database, cardId: string): Promise<string[]> {
  const rows = await db
    .select({ dependentId: dependencies.dependentId })
    .from(dependencies)
    .where(eq(dependencies.prerequisiteId, cardId));
  return rows.map((row) => row.dependentId);
}
