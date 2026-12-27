import { type Database, type DeletedCardContents, deletedCards } from "@kanbranch/db";
import { and, eq, lt } from "drizzle-orm";
import { inWorkspacesOf } from "./workspaces";

export type DeletedCardRow = typeof deletedCards.$inferSelect;

/**
 * Keeps what a card held as it is deleted, replacing what an earlier delete of it kept, until it
 * is restored or expires (`forgetExpiredDeletions`).
 */
export async function saveDeletedCard(
  db: Database,
  card: { id: string; workspaceId: string; boardId: string; number: number },
  contents: DeletedCardContents,
  deletedBy: string,
): Promise<void> {
  const values = {
    cardId: card.id,
    workspaceId: card.workspaceId,
    boardId: card.boardId,
    number: card.number,
    contents,
    deletedBy,
  };
  await db
    .insert(deletedCards)
    .values(values)
    .onConflictDoUpdate({
      target: deletedCards.cardId,
      set: { ...values, deletedAt: new Date() },
    });
}

/** The deleted card, if `userId` is a member of its workspace. */
export async function findDeletedCard(
  db: Database,
  cardId: string,
  userId: string,
): Promise<DeletedCardRow | undefined> {
  const [row] = await db
    .select()
    .from(deletedCards)
    .where(
      and(eq(deletedCards.cardId, cardId), inWorkspacesOf(db, deletedCards.workspaceId, userId)),
    );
  return row;
}

/** The workspace's deleted card with this number, if `userId` is a member of the workspace. */
export async function findDeletedCardByNumber(
  db: Database,
  workspaceId: string,
  number: number,
  userId: string,
): Promise<DeletedCardRow | undefined> {
  const [row] = await db
    .select()
    .from(deletedCards)
    .where(
      and(
        eq(deletedCards.workspaceId, workspaceId),
        eq(deletedCards.number, number),
        inWorkspacesOf(db, deletedCards.workspaceId, userId),
      ),
    );
  return row;
}

/** Forgets the cards of every board deleted before `time`. */
export async function forgetCardsDeletedBefore(db: Database, time: Date): Promise<void> {
  await db.delete(deletedCards).where(lt(deletedCards.deletedAt, time));
}

/** Forgets the deleted card, once restored. False if nothing kept it, as when restored already. */
export async function forgetDeletedCard(db: Database, cardId: string): Promise<boolean> {
  const forgotten = await db
    .delete(deletedCards)
    .where(eq(deletedCards.cardId, cardId))
    .returning({ cardId: deletedCards.cardId });
  return forgotten.length > 0;
}
