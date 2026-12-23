import type { BoardChange, Dependency } from "@kanbranch/core";
import {
  agents,
  boardColumns,
  boards,
  cards,
  cardTags,
  type Database,
  deletedCards,
  dependencies,
  historyEntries,
  scaleLevels,
  scales,
  tags,
  users,
  workspaces,
} from "@kanbranch/db";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { BoardRow } from "./boards";
import type { CardRow, ContributorRow } from "./cards";
import type { ColumnRow } from "./columns";
import type { LevelRow, ScaleRow } from "./scales";
import { listTags, type TagRow } from "./tags";

/** A change to one of a workspace's boards, and who made it, by id. */
export interface WorkspaceChangeRow {
  readonly boardId: string;
  readonly actorId: string | null;
  readonly at: Date;
  readonly change: BoardChange;
}

/** Everything a workspace holds but its members, its agents and what each person chose. */
export interface WorkspaceContents {
  readonly workspace: typeof workspaces.$inferSelect;
  /** Oldest first. */
  readonly boards: readonly BoardRow[];
  /** In display order within their board. */
  readonly columns: readonly ColumnRow[];
  /** Newest to their column first, as people who haven't ordered it see them. */
  readonly cards: readonly CardRow[];
  /** Oldest first. */
  readonly dependencies: readonly Dependency[];
  /** The workspace's own and its boards'. */
  readonly scales: readonly ScaleRow[];
  /** Lowest first within their scale. */
  readonly levels: readonly LevelRow[];
  /** By name. */
  readonly tags: readonly TagRow[];
  /** By tag name. */
  readonly cardTags: readonly { readonly cardId: string; readonly tagName: string }[];
  /** Oldest first. */
  readonly changes: readonly WorkspaceChangeRow[];
  /** The numbers of deleted cards their boards still keep, which old rules may name. */
  readonly deletedCards: readonly { readonly id: string; readonly number: number }[];
  /** Everyone who added or changed something, by id. */
  readonly contributors: ReadonlyMap<string, ContributorRow>;
}

/**
 * Loads all of a workspace as it is at one moment, whatever others change meanwhile. Callers
 * check first that the user may read it.
 *
 * @returns Undefined if the workspace does not exist.
 */
export async function loadWorkspaceContents(
  db: Database,
  workspaceId: string,
): Promise<WorkspaceContents | undefined> {
  return db.transaction(
    async (tx) => {
      const [workspace] = await tx.select().from(workspaces).where(eq(workspaces.id, workspaceId));
      if (workspace === undefined) {
        return undefined;
      }
      const [
        boardRows,
        columnRows,
        cardRows,
        dependencyRows,
        scaleRows,
        levelRows,
        tagRows,
        cardTagRows,
        changeRows,
        deletedCardRows,
        contributorRows,
      ] = await Promise.all([
        tx.select().from(boards).where(eq(boards.workspaceId, workspaceId)).orderBy(asc(boards.id)),
        tx
          .select()
          .from(boardColumns)
          .where(eq(boardColumns.workspaceId, workspaceId))
          .orderBy(asc(boardColumns.position)),
        tx
          .select()
          .from(cards)
          .where(eq(cards.workspaceId, workspaceId))
          .orderBy(desc(cards.arrivedAt), desc(cards.number)),
        tx
          .select({
            prerequisite: dependencies.prerequisiteId,
            dependent: dependencies.dependentId,
          })
          .from(dependencies)
          .where(eq(dependencies.workspaceId, workspaceId))
          .orderBy(asc(dependencies.createdAt), asc(dependencies.prerequisiteId)),
        tx.select().from(scales).where(eq(scales.workspaceId, workspaceId)),
        tx
          .select()
          .from(scaleLevels)
          .where(eq(scaleLevels.workspaceId, workspaceId))
          .orderBy(asc(scaleLevels.position)),
        listTags(tx, workspaceId),
        tx
          .select({ cardId: cardTags.cardId, tagName: tags.name })
          .from(cardTags)
          .innerJoin(tags, eq(tags.id, cardTags.tagId))
          .where(eq(cardTags.workspaceId, workspaceId))
          .orderBy(asc(sql`lower(${tags.name})`)),
        tx
          .select({
            boardId: historyEntries.boardId,
            actorId: historyEntries.actorId,
            at: historyEntries.createdAt,
            change: historyEntries.change,
          })
          .from(historyEntries)
          .where(eq(historyEntries.workspaceId, workspaceId))
          .orderBy(asc(historyEntries.id)),
        tx
          .select({ id: deletedCards.cardId, number: deletedCards.number })
          .from(deletedCards)
          .where(eq(deletedCards.workspaceId, workspaceId)),
        tx
          .select({ id: users.id, name: users.name, agentId: agents.userId })
          .from(users)
          .leftJoin(agents, eq(agents.userId, users.id))
          .where(
            sql`${users.id} in (
              select ${cards.createdBy} from ${cards} where ${cards.workspaceId} = ${workspaceId}
              union select ${cards.updatedBy} from ${cards} where ${cards.workspaceId} = ${workspaceId}
              union select ${historyEntries.actorId} from ${historyEntries} where ${historyEntries.workspaceId} = ${workspaceId}
            )`,
          ),
      ]);
      return {
        workspace,
        boards: boardRows,
        columns: columnRows,
        cards: cardRows,
        dependencies: dependencyRows,
        scales: scaleRows,
        levels: levelRows,
        tags: tagRows,
        cardTags: cardTagRows,
        changes: changeRows,
        deletedCards: deletedCardRows,
        contributors: new Map(
          contributorRows.map(({ id, name, agentId }) => [
            id,
            { id, name, isAgent: agentId !== null },
          ]),
        ),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
