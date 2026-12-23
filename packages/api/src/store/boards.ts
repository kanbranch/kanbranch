import type { ColumnPreset, Dependency, LockPolicy } from "@kanbranch/core";
import { boardColumns, boards, cardPlaces, cards, type Database } from "@kanbranch/db";
import { and, asc, eq, getTableColumns, inArray } from "drizzle-orm";
import { withSequentialPositions } from "../positions";
import { PLACE_COLUMNS, placesOf, VIEW_ORDER, type ViewedCardRow } from "./card-places";
import type { ColumnRow } from "./columns";
import { listDependencies } from "./dependencies";
import { singleRow } from "./rows";
import { listBoardCardTags } from "./tags";
import { inWorkspacesOf } from "./workspaces";

export type BoardRow = typeof boards.$inferSelect;

export interface BoardContents {
  /** In display order. */
  readonly columns: ColumnRow[];
  /**
   * As the person who loaded them sees them: grouped by column, in the order they see each
   * column's cards.
   */
  readonly cards: ViewedCardRow[];
  /** Oldest first. */
  readonly dependencies: Dependency[];
  /** The tags of each card that has some, by name. */
  readonly tagIdsByCard: ReadonlyMap<string, readonly string[]>;
}

/** Creates a board with `columns`, in their order, atomically. */
export async function insertBoard(
  db: Database,
  values: {
    workspaceId: string;
    name: string;
    lockPolicy?: LockPolicy | undefined;
    columns: readonly ColumnPreset[];
  },
): Promise<{ board: BoardRow; columns: ColumnRow[] }> {
  const { columns: presets, ...boardValues } = values;
  const { workspaceId } = values;
  return db.transaction(async (tx) => {
    const board = singleRow(
      await tx.insert(boards).values(boardValues).returning(),
      "Board insert",
    );
    const columns = await tx
      .insert(boardColumns)
      .values(
        withSequentialPositions(presets).map(({ name, category, position }) => ({
          name,
          category,
          position,
          workspaceId,
          boardId: board.id,
        })),
      )
      .returning();
    return { board, columns: columns.toSorted(comparePositions) };
  });
}

/** A board with how much it holds, for lists that leave its contents out. */
export interface BoardSummaryRow extends BoardRow {
  readonly columnCount: number;
  readonly cardCount: number;
  /** Cards in columns of the done category. */
  readonly doneCardCount: number;
}

/** Oldest first. */
export async function listBoards(db: Database, workspaceId: string): Promise<BoardSummaryRow[]> {
  const doneColumns = db
    .select({ id: boardColumns.id })
    .from(boardColumns)
    .where(and(eq(boardColumns.boardId, boards.id), eq(boardColumns.category, "done")));
  return db
    .select({
      ...getTableColumns(boards),
      columnCount: db.$count(boardColumns, eq(boardColumns.boardId, boards.id)),
      cardCount: db.$count(cards, eq(cards.boardId, boards.id)),
      doneCardCount: db.$count(
        cards,
        and(eq(cards.boardId, boards.id), inArray(cards.columnId, doneColumns)),
      ),
    })
    .from(boards)
    .where(eq(boards.workspaceId, workspaceId))
    .orderBy(asc(boards.id));
}

/** The board, if `userId` is a member of its workspace. */
export async function findBoard(
  db: Database,
  id: string,
  userId: string,
): Promise<BoardRow | undefined> {
  const [row] = await db
    .select()
    .from(boards)
    .where(and(eq(boards.id, id), inWorkspacesOf(db, boards.workspaceId, userId)));
  return row;
}

/**
 * Locks the board row until the transaction ends, so changes that read the board and then
 * write run one at a time. Without it, two requests could each add half of a cycle, or move
 * a card while its prerequisite moves back, and both pass their checks.
 *
 * @returns The board, or undefined if it does not exist.
 */
export async function lockBoard(db: Database, id: string): Promise<BoardRow | undefined> {
  const [row] = await db.select().from(boards).where(eq(boards.id, id)).for("update");
  return row;
}

/**
 * Locks every board of the workspace as `lockBoard` does, for changes to what they share that
 * reach their cards. Always in the same order, so two of them can't wait for each other.
 */
export async function lockWorkspaceBoards(db: Database, workspaceId: string): Promise<void> {
  await db
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.workspaceId, workspaceId))
    .orderBy(asc(boards.id))
    .for("update");
}

/** The board's columns, cards, links and card tags, its cards placed as `viewerId` placed them. */
export async function loadBoardContents(
  db: Database,
  boardId: string,
  viewerId: string,
): Promise<BoardContents> {
  const [columns, boardCards, boardDependencies, tagIdsByCard] = await Promise.all([
    db
      .select()
      .from(boardColumns)
      .where(eq(boardColumns.boardId, boardId))
      .orderBy(asc(boardColumns.position)),
    db
      .select({ ...getTableColumns(cards), ...PLACE_COLUMNS })
      .from(cards)
      .leftJoin(cardPlaces, placesOf(viewerId))
      .where(eq(cards.boardId, boardId))
      .orderBy(asc(cards.columnId), ...VIEW_ORDER),
    listDependencies(db, boardId),
    listBoardCardTags(db, boardId),
  ]);
  return { columns, cards: boardCards, dependencies: boardDependencies, tagIdsByCard };
}

export async function updateBoard(
  db: Database,
  id: string,
  changes: { name?: string | undefined; lockPolicy?: LockPolicy | undefined },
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
