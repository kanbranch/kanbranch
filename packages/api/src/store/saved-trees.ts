import { type Database, type SavedTreeGroup, type SavedTreeSpot, savedTrees } from "@kanbranch/db";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { PlaceOwner } from "./card-places";
import { singleRow } from "./rows";

export type SavedTreeRow = typeof savedTrees.$inferSelect;

/** What a saved arrangement holds, all of which can be changed. */
export interface SavedTreeContents {
  readonly name: string;
  readonly spots: Record<string, SavedTreeSpot>;
  readonly groups: SavedTreeGroup[];
}

/** The owner's arrangements of the board's tree, by name whatever its case. */
export async function listSavedTrees(
  db: Database,
  { userId, boardId }: PlaceOwner,
): Promise<SavedTreeRow[]> {
  return db
    .select()
    .from(savedTrees)
    .where(and(eq(savedTrees.userId, userId), eq(savedTrees.boardId, boardId)))
    .orderBy(asc(sql`lower(${savedTrees.name})`), asc(savedTrees.id));
}

/** The arrangement, if `userId` saved it. It goes when they leave its workspace. */
export async function findSavedTree(
  db: Database,
  id: string,
  userId: string,
): Promise<SavedTreeRow | undefined> {
  const [row] = await db
    .select()
    .from(savedTrees)
    .where(and(eq(savedTrees.id, id), eq(savedTrees.userId, userId)));
  return row;
}

/** Whether another of the owner's arrangements than `exceptId` has `name`, whatever its case. */
export async function hasSavedTreeNamed(
  db: Database,
  { userId, boardId }: PlaceOwner,
  name: string,
  exceptId?: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: savedTrees.id })
    .from(savedTrees)
    .where(
      and(
        eq(savedTrees.userId, userId),
        eq(savedTrees.boardId, boardId),
        eq(sql`lower(${savedTrees.name})`, name.toLowerCase()),
        exceptId === undefined ? undefined : ne(savedTrees.id, exceptId),
      ),
    );
  return row !== undefined;
}

export async function insertSavedTree(
  db: Database,
  owner: PlaceOwner & { readonly workspaceId: string },
  contents: SavedTreeContents,
): Promise<SavedTreeRow> {
  return singleRow(
    await db
      .insert(savedTrees)
      .values({ ...owner, ...contents })
      .returning(),
    "Saved tree insert",
  );
}

export async function updateSavedTree(
  db: Database,
  id: string,
  changes: { [Key in keyof SavedTreeContents]?: SavedTreeContents[Key] | undefined },
): Promise<SavedTreeRow | undefined> {
  const [row] = await db
    .update(savedTrees)
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(savedTrees.id, id))
    .returning();
  return row;
}

/** Deletes the arrangement. False if it did not exist. */
export async function deleteSavedTree(db: Database, id: string): Promise<boolean> {
  const deleted = await db
    .delete(savedTrees)
    .where(eq(savedTrees.id, id))
    .returning({ id: savedTrees.id });
  return deleted.length > 0;
}
