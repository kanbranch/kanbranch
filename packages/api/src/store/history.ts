import type { BoardChange } from "@kanbranch/core";
import {
  agents,
  type Database,
  deletedCards,
  historyEntries,
  importedAuthors,
  users,
} from "@kanbranch/db";
import { and, desc, eq, gt, lt, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type AuthorRow, authorIsAgent } from "./authors";

/** An entry of a board's history, with who made the change, if they still exist. */
export interface HistoryEntryRow {
  readonly id: string;
  readonly createdAt: Date;
  readonly actor: AuthorRow | null;
  readonly change: BoardChange;
  /** Whether it is the last delete of a card its board still keeps, so it can be restored. */
  readonly restorable: boolean;
}

/** Adds `change` to its board's history, made by `actorId` now. */
export async function recordChange(
  db: Database,
  board: { id: string; workspaceId: string },
  actorId: string,
  change: BoardChange,
): Promise<void> {
  await db
    .insert(historyEntries)
    .values({ workspaceId: board.workspaceId, boardId: board.id, actorId, change });
}

/**
 * A board's history, newest first: at most `limit` entries, older than the entry `before` when
 * given, so that pages follow each other.
 */
export async function listHistory(
  db: Database,
  boardId: string,
  { before, limit }: { before?: string | undefined; limit: number },
): Promise<HistoryEntryRow[]> {
  const later = alias(historyEntries, "later_entries");
  const deletedCardIn = (entries: typeof historyEntries | typeof later) =>
    sql<string>`case when ${entries.change}->>'kind' = 'cardDeleted' then ${entries.change}->'card'->>'id' end`;
  const rows = await db
    .select({
      id: historyEntries.id,
      createdAt: historyEntries.createdAt,
      change: historyEntries.change,
      actorId: users.id,
      actorName: users.name,
      actorIsAgent: authorIsAgent(),
      keptCardId: deletedCards.cardId,
    })
    .from(historyEntries)
    .leftJoin(users, eq(users.id, historyEntries.actorId))
    .leftJoin(agents, eq(agents.userId, historyEntries.actorId))
    .leftJoin(importedAuthors, eq(importedAuthors.userId, historyEntries.actorId))
    .leftJoin(
      deletedCards,
      and(
        eq(deletedCards.boardId, historyEntries.boardId),
        eq(sql`${deletedCards.cardId}::text`, deletedCardIn(historyEntries)),
        // A card restored and deleted again has an entry for each delete.
        notExists(
          db
            .select({ id: later.id })
            .from(later)
            .where(
              and(
                eq(later.boardId, historyEntries.boardId),
                gt(later.id, historyEntries.id),
                eq(deletedCardIn(later), deletedCardIn(historyEntries)),
              ),
            ),
        ),
      ),
    )
    .where(
      and(
        eq(historyEntries.boardId, boardId),
        before === undefined ? undefined : lt(historyEntries.id, before),
      ),
    )
    .orderBy(desc(historyEntries.id))
    .limit(limit);
  return rows.map(({ id, createdAt, change, actorId, actorName, actorIsAgent, keptCardId }) => ({
    id,
    createdAt,
    change,
    actor:
      actorId === null || actorName === null
        ? null
        : { id: actorId, name: actorName, isAgent: actorIsAgent },
    restorable: keptCardId !== null,
  }));
}
