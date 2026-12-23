import type { CardScale, UnlockCondition } from "@kanbranch/core";
import {
  agents,
  boardColumns,
  boards,
  cards,
  cardTags,
  type Database,
  type LostRating,
  users,
  workspaces,
} from "@kanbranch/db";
import { and, asc, desc, eq, exists, ilike, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import type { Positioned } from "../positions";
import { singleRow } from "./rows";
import { inWorkspacesOf } from "./workspaces";

export type CardRow = typeof cards.$inferSelect;

/**
 * Creates a card with the next number of its workspace, added and last changed by `createdBy`.
 * The workspace's counter and the card change together, so a refused insert, such as a
 * position race, uses up no number.
 *
 * @throws Error if the workspace does not exist.
 */
export async function insertCard(
  db: Database,
  values: {
    workspaceId: string;
    boardId: string;
    columnId: string;
    title: string;
    description?: string | undefined;
    position: string;
    priorityId?: string | null | undefined;
    complexityId?: string | null | undefined;
    createdBy: string;
  },
): Promise<CardRow> {
  return db.transaction(async (tx) => {
    const { number } = singleRow(
      await tx
        .update(workspaces)
        .set({
          lastCardNumber: sql`${workspaces.lastCardNumber} + 1`,
          // Numbering a card is no change to the workspace itself.
          updatedAt: sql`${workspaces.updatedAt}`,
        })
        .where(eq(workspaces.id, values.workspaceId))
        .returning({ number: workspaces.lastCardNumber }),
      "Workspace card counter update",
    );
    return singleRow(
      await tx
        .insert(cards)
        .values({ ...values, updatedBy: values.createdBy, number })
        .returning(),
      "Card insert",
    );
  });
}

/**
 * Puts a deleted card back with its own id and number, which no other card took, as numbers are
 * never given twice: besides `insertCard`, the one way cards come to be. Who added it stays,
 * unless their account is gone, and `restoredBy` changed it last.
 */
export async function restoreCard(
  db: Database,
  values: {
    id: string;
    workspaceId: string;
    boardId: string;
    columnId: string;
    number: number;
    title: string;
    description: string;
    position: string;
    unlockCondition: UnlockCondition | null;
    priorityId: string | null;
    complexityId: string | null;
    treeX: number | null;
    treeY: number | null;
    createdBy: string | null;
    createdAt: Date;
    restoredBy: string;
  },
): Promise<CardRow> {
  const { createdBy, restoredBy, ...card } = values;
  return singleRow(
    await db
      .insert(cards)
      .values({
        ...card,
        createdBy:
          createdBy === null
            ? null
            : sql`(select ${users.id} from ${users} where ${users.id} = ${createdBy})`,
        updatedBy: restoredBy,
      })
      .returning(),
    "Card restore",
  );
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

/**
 * The card, locked until the transaction ends so nobody changes it meanwhile. Lock its board
 * first, as every write that locks both does.
 */
export async function lockCard(db: Database, id: string): Promise<CardRow | undefined> {
  const [row] = await db.select().from(cards).where(eq(cards.id, id)).for("update");
  return row;
}

/** The workspace's card with this number, if `userId` is a member of the workspace. */
export async function findCardByNumber(
  db: Database,
  workspaceId: string,
  number: number,
  userId: string,
): Promise<CardRow | undefined> {
  const [row] = await db
    .select()
    .from(cards)
    .where(
      and(
        eq(cards.workspaceId, workspaceId),
        eq(cards.number, number),
        inWorkspacesOf(db, cards.workspaceId, userId),
      ),
    );
  return row;
}

/** A card as listed across its workspace's boards, with where it sits. */
export type WorkspaceCardRow = Pick<
  CardRow,
  "id" | "number" | "boardId" | "columnId" | "title" | "description" | "createdAt" | "updatedAt"
> & {
  boardName: string;
  columnName: string;
  category: (typeof boardColumns.$inferSelect)["category"];
};

/**
 * The workspace's cards, at most `limit`, most recently changed first. With `words`, only those
 * whose title or description contains each one, whatever its case, those whose title has them
 * all first; with `tagIds`, only those with each of these tags. Trusts its caller to have
 * checked the workspace is the user's.
 */
export async function listWorkspaceCards(
  db: Database,
  workspaceId: string,
  { words, tagIds, limit }: { words: readonly string[]; tagIds: readonly string[]; limit: number },
): Promise<WorkspaceCardRow[]> {
  const tagged = tagIds.map((tagId) =>
    exists(
      db
        .select({ cardId: cardTags.cardId })
        .from(cardTags)
        .where(and(eq(cardTags.cardId, cards.id), eq(cardTags.tagId, tagId))),
    ),
  );
  const patterns = words.map(likePattern);
  const inTitle = patterns.map((pattern) => ilike(cards.title, pattern));
  const found = patterns.map((pattern, index) =>
    or(inTitle[index], ilike(cards.description, pattern)),
  );
  const titleFirst: SQL[] = inTitle.length === 0 ? [] : [desc(sql`${and(...inTitle)}`)];
  return db
    .select({
      id: cards.id,
      number: cards.number,
      boardId: cards.boardId,
      columnId: cards.columnId,
      title: cards.title,
      description: cards.description,
      createdAt: cards.createdAt,
      updatedAt: cards.updatedAt,
      boardName: boards.name,
      columnName: boardColumns.name,
      category: boardColumns.category,
    })
    .from(cards)
    .innerJoin(boards, eq(boards.id, cards.boardId))
    .innerJoin(boardColumns, eq(boardColumns.id, cards.columnId))
    .where(and(eq(cards.workspaceId, workspaceId), ...found, ...tagged))
    .orderBy(...titleFirst, desc(cards.updatedAt), desc(cards.number))
    .limit(limit);
}

/** An `ilike` pattern matching text that contains `word`, its wildcards taken as they are. */
function likePattern(word: string): string {
  return `%${word.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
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

/**
 * Gives cards new positions in one statement, leaving their `updatedAt` alone: ordering cards
 * doesn't change them. The keys must not collide with any their column still holds.
 */
export async function setCardPositions(
  db: Database,
  positions: readonly Positioned[],
): Promise<void> {
  if (positions.length === 0) {
    return;
  }
  const rows = sql.join(
    positions.map(({ id, position }) => sql`(${id}::uuid, ${position})`),
    sql`, `,
  );
  await db.execute(
    sql`update ${cards} set position = arranged.position from (values ${rows}) as arranged(id, position) where ${cards.id} = arranged.id`,
  );
}

/** Where a card goes in the tree view, or null to let the tree place it. */
export interface TreeSpotRow {
  readonly cardId: string;
  readonly spot: { readonly x: number; readonly y: number } | null;
}

/**
 * Puts cards of the board in new places in its tree, leaving their `updatedAt` alone, as ordering
 * them does. Cards that are not on the board are passed over.
 *
 * @returns The ids of the cards placed.
 */
export async function setTreeSpots(
  db: Database,
  boardId: string,
  spots: readonly TreeSpotRow[],
): Promise<string[]> {
  if (spots.length === 0) {
    return [];
  }
  const rows = sql.join(
    spots.map(
      ({ cardId, spot }) =>
        sql`(${cardId}::uuid, ${spot?.x ?? null}::int, ${spot?.y ?? null}::int)`,
    ),
    sql`, `,
  );
  const placed = await db.execute<{ id: string }>(
    sql`update ${cards} set tree_x = placed.x, tree_y = placed.y from (values ${rows}) as placed(id, x, y) where ${cards.id} = placed.id and ${cards.boardId} = ${boardId} returning ${cards.id}`,
  );
  return placed.map(({ id }) => id);
}

/** Changes the card as `changedBy`, the person or agent it then names as its last editor. */
export async function updateCard(
  db: Database,
  id: string,
  changedBy: string,
  changes: {
    title?: string | undefined;
    description?: string | undefined;
    columnId?: string | undefined;
    position?: string | undefined;
    /** Null resets the card to the default rule. */
    unlockCondition?: UnlockCondition | null | undefined;
    priorityId?: string | null | undefined;
    complexityId?: string | null | undefined;
  },
): Promise<CardRow | undefined> {
  const [row] = await db
    .update(cards)
    .set({ ...changes, updatedBy: changedBy })
    .where(eq(cards.id, id))
    .returning();
  return row;
}

/**
 * Marks the card changed now by `changedBy`, for changes kept in other tables, such as its
 * tags.
 */
export async function touchCard(
  db: Database,
  id: string,
  changedBy: string,
): Promise<CardRow | undefined> {
  const [row] = await db
    .update(cards)
    .set({ updatedAt: new Date(), updatedBy: changedBy })
    .where(eq(cards.id, id))
    .returning();
  return row;
}

/**
 * Rates every card rated `levelId` on the `kind` scale with `replacementId`, or none, as
 * `changedBy`.
 *
 * @returns How many cards that changed on each board, by its id, boards without any left out.
 */
export async function replaceLevel(
  db: Database,
  kind: CardScale,
  levelId: string,
  replacementId: string | null,
  changedBy: string,
): Promise<ReadonlyMap<string, number>> {
  const [changes, column] =
    kind === "priority"
      ? [{ priorityId: replacementId }, cards.priorityId]
      : [{ complexityId: replacementId }, cards.complexityId];
  const changed = await db
    .update(cards)
    .set({ ...changes, updatedBy: changedBy })
    .where(eq(column, levelId))
    .returning({ boardId: cards.boardId });
  const counts = new Map<string, number>();
  for (const { boardId } of changed) {
    counts.set(boardId, (counts.get(boardId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Rates the board's cards rated with a level of `kind` with the level `levels` maps it to, or
 * none for null, as `changedBy`. Cards rated with a level it doesn't name keep it.
 */
export async function remapLevels(
  db: Database,
  boardId: string,
  kind: CardScale,
  levels: ReadonlyMap<string, string | null>,
  changedBy: string,
): Promise<void> {
  const column = kind === "priority" ? cards.priorityId : cards.complexityId;
  for (const [from, to] of levels) {
    const changes = kind === "priority" ? { priorityId: to } : { complexityId: to };
    await db
      .update(cards)
      .set({ ...changes, updatedBy: changedBy })
      .where(and(eq(cards.boardId, boardId), eq(column, from)));
  }
}

/**
 * The board's cards rated with a level of `kind` that `levels` maps to another, or to null for
 * none, as `remapLevels` would change them, for giving those ratings back later.
 */
export async function listLostRatings(
  db: Database,
  boardId: string,
  kind: CardScale,
  levels: ReadonlyMap<string, string | null>,
): Promise<LostRating[]> {
  const column = kind === "priority" ? cards.priorityId : cards.complexityId;
  const rated = await db
    .select({ cardId: cards.id, levelId: column })
    .from(cards)
    .where(and(eq(cards.boardId, boardId), inArray(column, [...levels.keys()])));
  return rated.flatMap(({ cardId, levelId }) =>
    levelId === null ? [] : [{ cardId, from: levelId, to: levels.get(levelId) ?? null }],
  );
}

/**
 * Rates the board's cards again as they were before they lost those `ratings`, as `changedBy`.
 * Cards rated with something else since keep that.
 *
 * @returns How many cards got their rating back.
 */
export async function giveRatingsBack(
  db: Database,
  boardId: string,
  kind: CardScale,
  ratings: readonly LostRating[],
  changedBy: string,
): Promise<number> {
  const column = kind === "priority" ? cards.priorityId : cards.complexityId;
  const byChange = Map.groupBy(ratings, ({ from, to }) => `${from} ${to}`);
  let count = 0;
  for (const group of byChange.values()) {
    const [{ from, to } = { from: "", to: null }] = group;
    const changes = kind === "priority" ? { priorityId: from } : { complexityId: from };
    const changed = await db
      .update(cards)
      .set({ ...changes, updatedBy: changedBy })
      .where(
        and(
          eq(cards.boardId, boardId),
          inArray(
            cards.id,
            group.map(({ cardId }) => cardId),
          ),
          to === null ? isNull(column) : eq(column, to),
        ),
      )
      .returning({ id: cards.id });
    count += changed.length;
  }
  return count;
}

/** Someone who added or last changed one of a board's cards. */
export interface ContributorRow {
  readonly id: string;
  readonly name: string;
  readonly isAgent: boolean;
}

/**
 * The people and agents who added or last changed the board's cards, by name, whether or not
 * they are still members of its workspace.
 */
export async function listCardContributors(
  db: Database,
  boardId: string,
): Promise<ContributorRow[]> {
  const rows = await db
    .select({ id: users.id, name: users.name, agentId: agents.userId })
    .from(users)
    .leftJoin(agents, eq(agents.userId, users.id))
    .where(
      sql`${users.id} in (select ${cards.createdBy} from ${cards} where ${cards.boardId} = ${boardId} union select ${cards.updatedBy} from ${cards} where ${cards.boardId} = ${boardId})`,
    )
    .orderBy(asc(users.name), asc(users.id));
  return rows.map(({ id, name, agentId }) => ({ id, name, isAgent: agentId !== null }));
}

/** Deletes the card and its dependencies. False if it did not exist. */
export async function deleteCard(db: Database, id: string): Promise<boolean> {
  const deleted = await db.delete(cards).where(eq(cards.id, id)).returning({ id: cards.id });
  return deleted.length > 0;
}
