import { type Database, type DeletedPartContents, deletedParts } from "@kanbranch/db";
import { and, eq, lt, sql } from "drizzle-orm";
import { inWorkspacesOf } from "./workspaces";

type PartKind = DeletedPartContents["kind"];

/** A deleted part of a board of one kind, such as a column. */
export interface DeletedPart<Kind extends PartKind> {
  readonly id: string;
  readonly workspaceId: string;
  readonly boardId: string;
  readonly contents: Extract<DeletedPartContents, { kind: Kind }>;
}

/**
 * Keeps what a part of a board held as it is deleted, until it is restored or expires
 * (`forgetExpiredDeletions`).
 */
export async function saveDeletedPart(
  db: Database,
  part: { id: string; workspaceId: string; boardId: string },
  contents: DeletedPartContents,
): Promise<void> {
  const values = {
    id: part.id,
    workspaceId: part.workspaceId,
    boardId: part.boardId,
    contents,
  };
  await db
    .insert(deletedParts)
    .values(values)
    .onConflictDoUpdate({ target: deletedParts.id, set: { ...values, deletedAt: new Date() } });
}

/** The deleted part `id` if it is a `kind`, and `userId` a member of its workspace. */
export async function findDeletedPart<Kind extends PartKind>(
  db: Database,
  kind: Kind,
  id: string,
  userId: string,
): Promise<DeletedPart<Kind> | undefined> {
  const [row] = await db
    .select()
    .from(deletedParts)
    .where(
      and(
        eq(deletedParts.id, id),
        eq(sql`${deletedParts.contents}->>'kind'`, kind),
        inWorkspacesOf(db, deletedParts.workspaceId, userId),
      ),
    );
  // The query only takes parts of this kind.
  return row as DeletedPart<Kind> | undefined;
}

/** Forgets the parts of every board deleted before `time`. */
export async function forgetPartsDeletedBefore(db: Database, time: Date): Promise<void> {
  await db.delete(deletedParts).where(lt(deletedParts.deletedAt, time));
}

/** Forgets the deleted part, once restored. False if nothing kept it, as when restored already. */
export async function forgetDeletedPart(db: Database, id: string): Promise<boolean> {
  const forgotten = await db
    .delete(deletedParts)
    .where(eq(deletedParts.id, id))
    .returning({ id: deletedParts.id });
  return forgotten.length > 0;
}
