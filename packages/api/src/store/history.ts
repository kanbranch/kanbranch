import type { BoardChange } from "@kanbranch/core";
import { agents, type Database, historyEntries, users } from "@kanbranch/db";
import { and, desc, eq, lt } from "drizzle-orm";
import type { ContributorRow } from "./cards";

/** An entry of a board's history, with who made the change, if they still exist. */
export interface HistoryEntryRow {
  readonly id: string;
  readonly createdAt: Date;
  readonly actor: ContributorRow | null;
  readonly change: BoardChange;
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
  const rows = await db
    .select({
      id: historyEntries.id,
      createdAt: historyEntries.createdAt,
      change: historyEntries.change,
      actorId: users.id,
      actorName: users.name,
      agentId: agents.userId,
    })
    .from(historyEntries)
    .leftJoin(users, eq(users.id, historyEntries.actorId))
    .leftJoin(agents, eq(agents.userId, historyEntries.actorId))
    .where(
      and(
        eq(historyEntries.boardId, boardId),
        before === undefined ? undefined : lt(historyEntries.id, before),
      ),
    )
    .orderBy(desc(historyEntries.id))
    .limit(limit);
  return rows.map(({ id, createdAt, change, actorId, actorName, agentId }) => ({
    id,
    createdAt,
    change,
    actor:
      actorId === null || actorName === null
        ? null
        : { id: actorId, name: actorName, isAgent: agentId !== null },
  }));
}
