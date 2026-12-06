import type { UnlockCondition } from "@kanbranch/core";
import { cards, type Database } from "@kanbranch/db";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Positioned } from "../positions";
import { singleRow } from "./rows";
import { inWorkspacesOf } from "./workspaces";

export type CardRow = typeof cards.$inferSelect;

export async function insertCard(
  db: Database,
  values: {
    workspaceId: string;
    boardId: string;
    columnId: string;
    title: string;
    description?: string | undefined;
    position: string;
  },
): Promise<CardRow> {
  return singleRow(await db.insert(cards).values(values).returning(), "Card insert");
}

/** The card, if `userId` is a member of its workspace. */
export async function findCard(
  db: Database,
  id: string,
  userId: string,
): Promise<CardRow | undefined> {
  const [row] = await db
    .select()
    .from(cards)
    .where(and(eq(cards.id, id), inWorkspacesOf(db, cards.workspaceId, userId)));
  return row;
}

/** The cards with these ids, for a caller that already reached them through `findCard`. */
export async function listCardsById(db: Database, ids: readonly string[]): Promise<CardRow[]> {
  return ids.length === 0
    ? []
    : db
        .select()
        .from(cards)
        .where(inArray(cards.id, [...ids]));
}

/** The column's cards as `{ id, position }`, in display order. */
export async function listCardPositions(db: Database, columnId: string): Promise<Positioned[]> {
  return db
    .select({ id: cards.id, position: cards.position })
    .from(cards)
    .where(eq(cards.columnId, columnId))
    .orderBy(asc(cards.position));
}

export async function updateCard(
  db: Database,
  id: string,
  changes: {
    title?: string | undefined;
    description?: string | undefined;
    columnId?: string | undefined;
    position?: string | undefined;
    /** Null resets the card to the default rule. */
    unlockCondition?: UnlockCondition | null | undefined;
  },
): Promise<CardRow | undefined> {
  const [row] = await db.update(cards).set(changes).where(eq(cards.id, id)).returning();
  return row;
}

/** Deletes the card and its dependencies. False if it did not exist. */
export async function deleteCard(db: Database, id: string): Promise<boolean> {
  const deleted = await db.delete(cards).where(eq(cards.id, id)).returning({ id: cards.id });
  return deleted.length > 0;
}
