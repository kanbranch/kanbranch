import type { LevelColor } from "@kanbranch/core";
import { cardTags, type Database, tags } from "@kanbranch/db";
import { and, asc, count, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { singleRow } from "./rows";
import { inWorkspacesOf } from "./workspaces";

export type TagRow = typeof tags.$inferSelect;

/** The workspace's tags, by name whatever its case. */
export async function listTags(db: Database, workspaceId: string): Promise<TagRow[]> {
  return db
    .select()
    .from(tags)
    .where(eq(tags.workspaceId, workspaceId))
    .orderBy(asc(sql`lower(${tags.name})`), asc(tags.id));
}

/** The tag, if `userId` is a member of its workspace. */
export async function findTag(
  db: Database,
  id: string,
  userId: string,
): Promise<TagRow | undefined> {
  const [row] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, id), inWorkspacesOf(db, tags.workspaceId, userId)));
  return row;
}

/** Whether another tag of the workspace than `exceptId` has `name`, whatever its case. */
export async function hasTagNamed(
  db: Database,
  workspaceId: string,
  name: string,
  exceptId?: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: tags.id })
    .from(tags)
    .where(
      and(
        eq(tags.workspaceId, workspaceId),
        eq(sql`lower(${tags.name})`, name.toLowerCase()),
        exceptId === undefined ? undefined : ne(tags.id, exceptId),
      ),
    );
  return row !== undefined;
}

export async function insertTag(
  db: Database,
  values: { workspaceId: string; name: string; color: LevelColor },
): Promise<TagRow> {
  return singleRow(await db.insert(tags).values(values).returning(), "Tag insert");
}

export async function updateTag(
  db: Database,
  id: string,
  changes: { name?: string | undefined; color?: LevelColor | undefined },
): Promise<TagRow | undefined> {
  const [row] = await db.update(tags).set(changes).where(eq(tags.id, id)).returning();
  return row;
}

/** Deletes the tag, which leaves the cards that had it. False if it did not exist. */
export async function deleteTag(db: Database, id: string): Promise<boolean> {
  const deleted = await db.delete(tags).where(eq(tags.id, id)).returning({ id: tags.id });
  return deleted.length > 0;
}

/** How many cards have the tag on each board, by its id, boards without any left out. */
export async function countTaggedCards(
  db: Database,
  tagId: string,
): Promise<ReadonlyMap<string, number>> {
  const rows = await db
    .select({ boardId: cardTags.boardId, cardCount: count() })
    .from(cardTags)
    .where(eq(cardTags.tagId, tagId))
    .groupBy(cardTags.boardId);
  return new Map(rows.map(({ boardId, cardCount }) => [boardId, cardCount]));
}

/** Each of a board's cards with tags, and their tags' ids, by tag name. */
export async function listBoardCardTags(
  db: Database,
  boardId: string,
): Promise<Map<string, string[]>> {
  const rows = await db
    .select({ cardId: cardTags.cardId, tagId: cardTags.tagId })
    .from(cardTags)
    .innerJoin(tags, eq(tags.id, cardTags.tagId))
    .where(eq(cardTags.boardId, boardId))
    .orderBy(asc(sql`lower(${tags.name})`), asc(tags.id));
  const byCard = new Map<string, string[]>();
  for (const { cardId, tagId } of rows) {
    byCard.set(cardId, [...(byCard.get(cardId) ?? []), tagId]);
  }
  return byCard;
}

/** The ids of a card's tags. */
export async function listCardTagIds(db: Database, cardId: string): Promise<string[]> {
  const rows = await db
    .select({ tagId: cardTags.tagId })
    .from(cardTags)
    .where(eq(cardTags.cardId, cardId));
  return rows.map(({ tagId }) => tagId);
}

/** The ones of `tagIds` that are not the workspace's tags. */
export async function strangerTagIds(
  db: Database,
  workspaceId: string,
  tagIds: readonly string[],
): Promise<string[]> {
  if (tagIds.length === 0) {
    return [];
  }
  const found = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.workspaceId, workspaceId), inArray(tags.id, [...tagIds])));
  return tagIds.filter((id) => !found.some((row) => row.id === id));
}

/** Gives the card exactly `tagIds`, tags of its workspace, keeping those it has already. */
export async function setCardTags(
  db: Database,
  card: { id: string; boardId: string; workspaceId: string },
  tagIds: readonly string[],
): Promise<void> {
  await db
    .delete(cardTags)
    .where(
      and(
        eq(cardTags.cardId, card.id),
        tagIds.length === 0 ? undefined : notInArray(cardTags.tagId, [...tagIds]),
      ),
    );
  if (tagIds.length > 0) {
    await db
      .insert(cardTags)
      .values(
        tagIds.map((tagId) => ({
          workspaceId: card.workspaceId,
          boardId: card.boardId,
          cardId: card.id,
          tagId,
        })),
      )
      .onConflictDoNothing();
  }
}
