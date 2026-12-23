import type { ColumnCategory } from "@kanbranch/core";
import { boardColumns, cards, type Database } from "@kanbranch/db";
import { and, asc, count, eq } from "drizzle-orm";
import type { Positioned } from "../positions";
import { singleRow } from "./rows";
import { inWorkspacesOf } from "./workspaces";

export type ColumnRow = typeof boardColumns.$inferSelect;

/** Adds a column, or puts a deleted one back when given its `id`. */
export async function insertColumn(
  db: Database,
  values: {
    id?: string;
    workspaceId: string;
    boardId: string;
    name: string;
    category: ColumnCategory;
    position: string;
  },
): Promise<ColumnRow> {
  return singleRow(await db.insert(boardColumns).values(values).returning(), "Column insert");
}

/** The column, if `userId` is a member of its workspace. */
export async function findColumn(
  db: Database,
  id: string,
  userId: string,
): Promise<ColumnRow | undefined> {
  const [row] = await db
    .select()
    .from(boardColumns)
    .where(and(eq(boardColumns.id, id), inWorkspacesOf(db, boardColumns.workspaceId, userId)));
  return row;
}

/** The board's columns as `{ id, position }`, in display order. */
export async function listColumnPositions(db: Database, boardId: string): Promise<Positioned[]> {
  return db
    .select({ id: boardColumns.id, position: boardColumns.position })
    .from(boardColumns)
    .where(eq(boardColumns.boardId, boardId))
    .orderBy(asc(boardColumns.position));
}

export async function updateColumn(
  db: Database,
  id: string,
  changes: {
    name?: string | undefined;
    category?: ColumnCategory | undefined;
    position?: string | undefined;
  },
): Promise<ColumnRow | undefined> {
  const [row] = await db
    .update(boardColumns)
    .set(changes)
    .where(eq(boardColumns.id, id))
    .returning();
  return row;
}

export async function countCardsInColumn(db: Database, columnId: string): Promise<number> {
  const [row] = await db.select({ total: count() }).from(cards).where(eq(cards.columnId, columnId));
  return row?.total ?? 0;
}

/** False if the column did not exist. Fails with `cards_column_fk` while it holds cards. */
export async function deleteColumn(db: Database, id: string): Promise<boolean> {
  const deleted = await db
    .delete(boardColumns)
    .where(eq(boardColumns.id, id))
    .returning({ id: boardColumns.id });
  return deleted.length > 0;
}
