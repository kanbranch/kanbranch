import type { Dependency } from "@kanbranch/core";
import { boards, type Database, dependencies } from "@kanbranch/db";
import { and, asc, eq } from "drizzle-orm";

/**
 * Locks the board row until the transaction ends, so graph changes on one board run one at
 * a time. Without it, two requests could each add half of a cycle and both pass the check.
 *
 * @returns False if the board does not exist.
 */
export async function lockBoard(db: Database, boardId: string): Promise<boolean> {
  const rows = await db
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.id, boardId))
    .for("update");
  return rows.length > 0;
}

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
