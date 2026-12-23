import { randomUUID } from "node:crypto";
import { CARD_SCALES } from "@kanbranch/core";
import {
  boardColumns,
  boards,
  cards,
  cardTags,
  type Database,
  dependencies,
  historyEntries,
  importedAuthors,
  scaleLevels,
  scales,
  tags,
  users,
  workspaceMembers,
  workspaces,
} from "@kanbranch/db";
import { sql } from "drizzle-orm";
import { withSequentialPositions } from "../positions";
import type { ExportedAuthor, ExportedBoard, WorkspaceExport } from "../workspace-export";
import { cardsOf, ImportedCardIds, namedCardNumbers } from "../workspace-import";
import { singleRow } from "./rows";

/** Rows per insert: Postgres takes at most 65,535 values in one, and no table here has 60 columns. */
const ROWS_PER_INSERT = 1000;

/**
 * Makes a workspace owned by `ownerId` from an exported one, whole or not at all. The file must
 * have no `importIssues`.
 *
 * @returns The new workspace's id.
 */
export async function importWorkspace(
  db: Database,
  file: WorkspaceExport,
  ownerId: string,
): Promise<string> {
  return db.transaction(async (tx) => {
    const { workspace } = file;
    const { id: workspaceId } = singleRow(
      await tx
        .insert(workspaces)
        .values({
          name: workspace.name,
          description: workspace.description,
          newBoardColumns: workspace.newBoardColumns,
          lastCardNumber: workspace.lastCardNumber,
          createdAt: new Date(workspace.createdAt),
        })
        .returning({ id: workspaces.id }),
      "Workspace import",
    );
    await tx.insert(workspaceMembers).values({ workspaceId, userId: ownerId, role: "owner" });

    const authorIds = await insertAuthors(tx, workspaceId, file);
    const tagIds = await insertTags(tx, workspaceId, workspace.tags);
    const sharedLevels = await insertLevels(tx, { workspaceId, boardId: null }, workspace.levels);
    const numbers = namedCardNumbers(file);
    const newIds = await orderedIds(tx, numbers.length);
    const cardIds = new ImportedCardIds(
      new Map(numbers.map((number, index) => [number, idAt(newIds, index)])),
    );

    const boardIds = await orderedIds(tx, file.boards.length);
    for (const [index, board] of file.boards.entries()) {
      await insertBoardFrom(tx, board, {
        workspaceId,
        boardId: idAt(boardIds, index),
        cardIds,
        authorIds,
        tagIds,
        sharedLevels,
      });
    }
    return workspaceId;
  });
}

/** Level ids by kind and name, as `levelKey` joins them. */
type LevelIds = ReadonlyMap<string, string>;

const levelKey = (kind: string, name: string) => `${kind}:${name}`;

interface ImportContext {
  readonly workspaceId: string;
  readonly boardId: string;
  readonly cardIds: ImportedCardIds;
  readonly authorIds: ReadonlyMap<string, string>;
  readonly tagIds: ReadonlyMap<string, string>;
  /** The workspace's levels, for the scales the board has none of its own of. */
  readonly sharedLevels: LevelIds;
}

async function insertBoardFrom(
  db: Database,
  board: ExportedBoard,
  { workspaceId, boardId, cardIds, authorIds, tagIds, sharedLevels }: ImportContext,
): Promise<void> {
  const owner = { workspaceId, boardId };
  await db.insert(boards).values({
    id: boardId,
    workspaceId,
    name: board.name,
    lockPolicy: board.lockPolicy,
    createdAt: new Date(board.createdAt),
  });
  const ownLevels = await insertLevels(db, owner, board.levels);
  const authorId = (author: ExportedAuthor) =>
    author === null ? null : (authorIds.get(authorKey(author)) ?? null);
  const levelId = (kind: (typeof CARD_SCALES)[number], name: string | null) => {
    const levels = board.levels[kind] === null ? sharedLevels : ownLevels;
    return name === null ? null : named(levels, levelKey(kind, name));
  };

  const columnIds = await orderedIds(db, board.columns.length);
  const columns = withSequentialPositions(board.columns).map((column, index) => ({
    ...column,
    id: idAt(columnIds, index),
  }));
  await insertAll(columns, (some) =>
    db.insert(boardColumns).values(
      some.map(({ id, name, category, position }) => ({
        id,
        ...owner,
        name,
        category,
        position,
      })),
    ),
  );
  await insertAll(
    columns.flatMap((column) => column.cards.map((card) => ({ card, columnId: column.id }))),
    (some) =>
      db.insert(cards).values(
        some.map(({ card, columnId }) => ({
          id: cardIds.idOf(card.number),
          ...owner,
          columnId,
          number: card.number,
          title: card.title,
          description: card.description,
          unlockCondition: cardIds.inRule(card.unlockCondition),
          priorityId: levelId("priority", card.priority),
          complexityId: levelId("complexity", card.complexity),
          arrivedAt: new Date(card.arrivedAt),
          createdAt: new Date(card.createdAt),
          createdBy: authorId(card.createdBy),
          updatedAt: new Date(card.updatedAt),
          updatedBy: authorId(card.updatedBy),
        })),
      ),
  );

  const boardCards = cardsOf(board);
  await insertAll(
    boardCards.flatMap(({ number, tags: names }) =>
      names.map((name) => ({ cardId: cardIds.idOf(number), tagId: named(tagIds, name) })),
    ),
    (some) => db.insert(cardTags).values(some.map((row) => ({ ...owner, ...row }))),
  );
  const links = boardCards.flatMap(({ number, prerequisites }) =>
    prerequisites.map((prerequisite) => ({
      prerequisiteId: cardIds.idOf(prerequisite),
      dependentId: cardIds.idOf(number),
    })),
  );
  // A millisecond apart, ending now, as links are listed oldest first.
  const firstLinkAt = Date.now() - links.length;
  await insertAll(
    links.map((link, index) => ({ ...link, createdAt: new Date(firstLinkAt + index) })),
    (some) => db.insert(dependencies).values(some.map((row) => ({ ...owner, ...row }))),
  );

  // History reads in the order of its ids.
  const entryIds = await orderedIds(db, board.history.length);
  await insertAll(
    board.history.map((entry, index) => ({ ...entry, id: idAt(entryIds, index) })),
    (some) =>
      db.insert(historyEntries).values(
        some.map(({ id, at, by, change }) => ({
          id,
          ...owner,
          actorId: authorId(by),
          change: cardIds.inChange(change),
          createdAt: new Date(at),
        })),
      ),
  );
}

/** Adds the scales and levels of a workspace, or those a board has of its own, by kind and name. */
async function insertLevels(
  db: Database,
  owner: { workspaceId: string; boardId: string | null },
  levels: ExportedBoard["levels"],
): Promise<LevelIds> {
  const ids = new Map<string, string>();
  for (const kind of CARD_SCALES) {
    const ofKind = levels[kind];
    if (ofKind === null) {
      continue;
    }
    const scale = singleRow(
      await db
        .insert(scales)
        .values({ ...owner, kind })
        .returning({ id: scales.id }),
      "Scale import",
    );
    await insertAll(withSequentialPositions(ofKind), async (some) => {
      const inserted = await db
        .insert(scaleLevels)
        .values(
          some.map(({ name, color, position }) => ({
            workspaceId: owner.workspaceId,
            scaleId: scale.id,
            name,
            color,
            position,
          })),
        )
        .returning({ id: scaleLevels.id, name: scaleLevels.name });
      for (const { id, name } of inserted) {
        ids.set(levelKey(kind, name), id);
      }
    });
  }
  return ids;
}

async function insertTags(
  db: Database,
  workspaceId: string,
  exported: WorkspaceExport["workspace"]["tags"],
): Promise<ReadonlyMap<string, string>> {
  const ids = new Map<string, string>();
  await insertAll(exported, async (some) => {
    const inserted = await db
      .insert(tags)
      .values(some.map(({ name, color }) => ({ workspaceId, name, color })))
      .returning({ id: tags.id, name: tags.name });
    for (const { id, name } of inserted) {
      ids.set(name, id);
    }
  });
  return ids;
}

const authorKey = ({ kind, name }: NonNullable<ExportedAuthor>) => `${kind}:${name}`;

/**
 * Adds the authors the file names as users nobody can sign in as, by `authorKey`. Better Auth
 * requires an email, so each gets a unique made-up one on a reserved domain.
 */
async function insertAuthors(
  db: Database,
  workspaceId: string,
  file: WorkspaceExport,
): Promise<ReadonlyMap<string, string>> {
  const named = file.boards.flatMap((board) => [
    ...cardsOf(board).flatMap(({ createdBy, updatedBy }) => [createdBy, updatedBy]),
    ...board.history.map(({ by }) => by),
  ]);
  const authors = new Map(
    named.flatMap((author) => (author === null ? [] : [[authorKey(author), author] as const])),
  );
  const newIds = await orderedIds(db, authors.size);
  const rows = [...authors].map(([key, author], index) => ({
    key,
    id: idAt(newIds, index),
    name: author.name,
    isAgent: author.kind === "agent",
  }));
  await insertAll(rows, async (some) => {
    await db.insert(users).values(
      some.map(({ id, name }) => ({
        id,
        name,
        email: `imported.${randomUUID()}@kanbranch.invalid`,
      })),
    );
    await db
      .insert(importedAuthors)
      .values(some.map(({ id, isAgent }) => ({ userId: id, workspaceId, isAgent })));
  });
  return new Map(rows.map(({ key, id }) => [key, id]));
}

/** `count` new ids as Postgres makes them, in order, for rows that name each other. */
async function orderedIds(db: Database, count: number): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(
    sql`select uuidv7() as id from generate_series(1, ${count}::int) order by 1`,
  );
  return rows.map(({ id }) => id);
}

function idAt(ids: readonly string[], index: number): string {
  const id = ids[index];
  if (id === undefined) {
    throw new Error(`Expected more than ${ids.length} new ids.`);
  }
  return id;
}

/** @throws Error if nothing imported has the name, which `importIssues` would have told. */
function named(ids: ReadonlyMap<string, string>, name: string): string {
  const id = ids.get(name);
  if (id === undefined) {
    throw new Error(`Nothing imported is named "${name}".`);
  }
  return id;
}

/** Inserts `rows` some at a time, in order. Nothing happens without any. */
async function insertAll<Row>(
  rows: readonly Row[],
  insert: (some: readonly Row[]) => Promise<unknown>,
): Promise<void> {
  for (let start = 0; start < rows.length; start += ROWS_PER_INSERT) {
    await insert(rows.slice(start, start + ROWS_PER_INSERT));
  }
}
