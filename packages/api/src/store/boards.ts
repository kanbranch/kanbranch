import type { ColumnCategory, Dependency } from "@kanbranch/core";
import { boardColumns, boards, cards, type Database } from "@kanbranch/db";
import { asc, eq } from "drizzle-orm";
import { withSequentialPositions } from "../positions";
import type { CardRow } from "./cards";
import type { ColumnRow } from "./columns";
import { listDependencies } from "./dependencies";
import { singleRow } from "./rows";

export type BoardRow = typeof boards.$inferSelect;

/** Columns every new board starts with. Users can rename, reorder or replace them. */
export const DEFAULT_COLUMNS: readonly { name: string; category: ColumnCategory }[] = [
  { name: "To do", category: "not_started" },
  { name: "In progress", category: "active" },
  { name: "Done", category: "done" },
];

export interface BoardContents {
  /** In display order. */
  readonly columns: ColumnRow[];
  /** Grouped by column, in display order within each column. */
  readonly cards: CardRow[];
  /** Oldest first. */
  readonly dependencies: Dependency[];
}

/** Creates a board with the default columns, atomically. */
export async function insertBoard(
  db: Database,
  workspaceId: string,
  name: string,
): Promise<{ board: BoardRow; columns: ColumnRow[] }> {
  return db.transaction(async (tx) => {
    const board = singleRow(
      await tx.insert(boards).values({ workspaceId, name }).returning(),
      "Board insert",
    );
    const columns = await tx
      .insert(boardColumns)
      .values(
        withSequentialPositions(DEFAULT_COLUMNS).map((column) => ({
          ...column,
          workspaceId,
          boardId: board.id,
        })),
      )
      .returning();
    return { board, columns: columns.toSorted(comparePositions) };
  });
}

/** Oldest first. */
export async function listBoards(db: Database, workspaceId: string): Promise<BoardRow[]> {
  return db
    .select()
    .from(boards)
    .where(eq(boards.workspaceId, workspaceId))
    .orderBy(asc(boards.id));
}

export async function findBoard(db: Database, id: string): Promise<BoardRow | undefined> {
  const [row] = await db.select().from(boards).where(eq(boards.id, id));
  return row;
}

export async function loadBoardContents(db: Database, boardId: string): Promise<BoardContents> {
  const [columns, boardCards, boardDependencies] = await Promise.all([
    db
      .select()
      .from(boardColumns)
      .where(eq(boardColumns.boardId, boardId))
      .orderBy(asc(boardColumns.position)),
    db
      .select()
      .from(cards)
      .where(eq(cards.boardId, boardId))
      .orderBy(asc(cards.columnId), asc(cards.position)),
    listDependencies(db, boardId),
  ]);
  return { columns, cards: boardCards, dependencies: boardDependencies };
}

export async function updateBoard(
  db: Database,
  id: string,
  changes: { name?: string | undefined },
): Promise<BoardRow | undefined> {
  const [row] = await db.update(boards).set(changes).where(eq(boards.id, id)).returning();
  return row;
}

/** Deletes the board with its columns, cards and dependencies. False if it did not exist. */
export async function deleteBoard(db: Database, id: string): Promise<boolean> {
  const deleted = await db.delete(boards).where(eq(boards.id, id)).returning({ id: boards.id });
  return deleted.length > 0;
}

function comparePositions(left: { position: string }, right: { position: string }): number {
  if (left.position === right.position) {
    return 0;
  }
  return left.position < right.position ? -1 : 1;
}
