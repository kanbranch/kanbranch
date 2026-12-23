import { CARD_SCALES, type CardScale, DEFAULT_LEVELS, type LevelColor } from "@kanbranch/core";
import { type Database, type DeletedLevel, scaleLevels, scales } from "@kanbranch/db";
import { and, asc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { withSequentialPositions } from "../positions";
import { singleRow } from "./rows";
import { inWorkspacesOf } from "./workspaces";

export type ScaleRow = typeof scales.$inferSelect;
export type LevelRow = typeof scaleLevels.$inferSelect;

/** A scale with its levels, lowest first. */
export interface ScaleWithLevels extends ScaleRow {
  readonly levels: LevelRow[];
}

/** A level with what its scale says about it. */
export interface PlacedLevelRow extends LevelRow {
  readonly kind: CardScale;
  /** The board whose own scale it is on, or null for its workspace's. */
  readonly boardId: string | null;
}

/** The scales a board's cards are rated on, one per kind. */
export type BoardScales = Readonly<Record<CardScale, ScaleWithLevels>>;

/** Gives a new workspace a scale of each kind with the default levels. */
export async function insertDefaultScales(db: Database, workspaceId: string): Promise<void> {
  const created = await db
    .insert(scales)
    .values(CARD_SCALES.map((kind) => ({ workspaceId, kind })))
    .returning();
  await db.insert(scaleLevels).values(
    created.flatMap((scale) =>
      withSequentialPositions(DEFAULT_LEVELS[scale.kind]).map((level) => ({
        ...level,
        workspaceId,
        scaleId: scale.id,
      })),
    ),
  );
}

/**
 * The scales a board's cards are rated on: for each kind, the board's own if it took one, else
 * its workspace's.
 *
 * @throws Error if the workspace lacks a scale of some kind, which every workspace has.
 */
export async function listBoardScales(
  db: Database,
  board: { id: string; workspaceId: string },
): Promise<BoardScales> {
  const candidates = await db
    .select()
    .from(scales)
    .where(
      and(
        eq(scales.workspaceId, board.workspaceId),
        or(isNull(scales.boardId), eq(scales.boardId, board.id)),
      ),
    );
  const withTheirLevels = await withLevels(db, candidates);

  function scaleOf(kind: CardScale): ScaleWithLevels {
    const ofKind = withTheirLevels.filter((scale) => scale.kind === kind);
    const chosen = ofKind.find((scale) => scale.boardId !== null) ?? ofKind[0];
    if (chosen === undefined) {
      throw new Error(`Workspace ${board.workspaceId} has no ${kind} scale.`);
    }
    return chosen;
  }

  return { priority: scaleOf("priority"), complexity: scaleOf("complexity") };
}

/** The workspace's own scales, the ones its boards use until they take theirs, with their levels. */
export async function listWorkspaceScales(
  db: Database,
  workspaceId: string,
): Promise<ScaleWithLevels[]> {
  const workspaceScales = await db
    .select()
    .from(scales)
    .where(and(eq(scales.workspaceId, workspaceId), isNull(scales.boardId)))
    .orderBy(asc(scales.kind));
  return withLevels(db, workspaceScales);
}

/** The scale, if `userId` is a member of its workspace. */
export async function findScale(
  db: Database,
  id: string,
  userId: string,
): Promise<ScaleRow | undefined> {
  const [row] = await db
    .select()
    .from(scales)
    .where(and(eq(scales.id, id), inWorkspacesOf(db, scales.workspaceId, userId)));
  return row;
}

/** The level with its scale's kind and board, if `userId` is a member of its workspace. */
export async function findLevel(
  db: Database,
  id: string,
  userId: string,
): Promise<PlacedLevelRow | undefined> {
  const [row] = await db
    .select({ level: scaleLevels, kind: scales.kind, boardId: scales.boardId })
    .from(scaleLevels)
    .innerJoin(scales, eq(scales.id, scaleLevels.scaleId))
    .where(and(eq(scaleLevels.id, id), inWorkspacesOf(db, scaleLevels.workspaceId, userId)));
  return row && { ...row.level, kind: row.kind, boardId: row.boardId };
}

/** The scale's levels, lowest first. */
export async function listLevels(db: Database, scaleId: string): Promise<LevelRow[]> {
  return db
    .select()
    .from(scaleLevels)
    .where(eq(scaleLevels.scaleId, scaleId))
    .orderBy(asc(scaleLevels.position));
}

/**
 * Whether another level of the scale has `name`, whatever its case.
 *
 * @param exceptId A level to leave out, such as the one being renamed.
 */
export async function hasLevelNamed(
  db: Database,
  scaleId: string,
  name: string,
  exceptId?: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: scaleLevels.id })
    .from(scaleLevels)
    .where(
      and(
        eq(scaleLevels.scaleId, scaleId),
        eq(sql`lower(${scaleLevels.name})`, name.toLowerCase()),
        exceptId === undefined ? undefined : ne(scaleLevels.id, exceptId),
      ),
    );
  return row !== undefined;
}

/** Adds a level, or puts a deleted one back when given its `id`. */
export async function insertLevel(
  db: Database,
  values: {
    id?: string;
    workspaceId: string;
    scaleId: string;
    name: string;
    color?: LevelColor | undefined;
    position: string;
  },
): Promise<LevelRow> {
  return singleRow(await db.insert(scaleLevels).values(values).returning(), "Level insert");
}

export async function updateLevel(
  db: Database,
  id: string,
  changes: {
    name?: string | undefined;
    color?: LevelColor | undefined;
    position?: string | undefined;
  },
): Promise<LevelRow | undefined> {
  const [row] = await db.update(scaleLevels).set(changes).where(eq(scaleLevels.id, id)).returning();
  return row;
}

/**
 * False if the level did not exist. Fails with `cards_priority_fk` or `cards_complexity_fk` while
 * cards are rated with it.
 */
export async function deleteLevel(db: Database, id: string): Promise<boolean> {
  const deleted = await db
    .delete(scaleLevels)
    .where(eq(scaleLevels.id, id))
    .returning({ id: scaleLevels.id });
  return deleted.length > 0;
}

/**
 * Gives a board a scale of its own with copies of `levels`, in their order.
 *
 * @returns The new scale, and the id of each copy by the id of the level it copies.
 */
export async function insertBoardScale(
  db: Database,
  board: { id: string; workspaceId: string },
  kind: CardScale,
  levels: readonly LevelRow[],
): Promise<{ scale: ScaleWithLevels; copies: ReadonlyMap<string, string> }> {
  const scale = singleRow(
    await db
      .insert(scales)
      .values({ workspaceId: board.workspaceId, boardId: board.id, kind })
      .returning(),
    "Scale insert",
  );
  const copied =
    levels.length === 0
      ? []
      : await db
          .insert(scaleLevels)
          .values(
            levels.map(({ name, color, position }) => ({
              workspaceId: board.workspaceId,
              scaleId: scale.id,
              name,
              color,
              position,
            })),
          )
          .returning();
  const byPosition = new Map(copied.map((copy) => [copy.position, copy.id]));
  const copies = new Map(
    levels.flatMap((level) => {
      const copyId = byPosition.get(level.position);
      return copyId === undefined ? [] : [[level.id, copyId] as const];
    }),
  );
  const ordered = copied.toSorted((first, second) => (first.position < second.position ? -1 : 1));
  return { scale: { ...scale, levels: ordered }, copies };
}

/** Puts a board's own scale back with its id and levels, as they were when it was deleted. */
export async function restoreBoardScale(
  db: Database,
  board: { id: string; workspaceId: string },
  scale: { id: string; kind: CardScale; levels: readonly DeletedLevel[] },
): Promise<ScaleWithLevels> {
  const { id, kind, levels } = scale;
  const restored = singleRow(
    await db
      .insert(scales)
      .values({ id, workspaceId: board.workspaceId, boardId: board.id, kind })
      .returning(),
    "Scale restore",
  );
  if (levels.length > 0) {
    await db
      .insert(scaleLevels)
      .values(levels.map((level) => ({ ...level, workspaceId: board.workspaceId, scaleId: id })));
  }
  return { ...restored, levels: await listLevels(db, id) };
}

/** Deletes a scale with its levels. Fails with a card key while cards are rated with them. */
export async function deleteScale(db: Database, id: string): Promise<void> {
  await db.delete(scales).where(eq(scales.id, id));
}

async function withLevels(db: Database, rows: readonly ScaleRow[]): Promise<ScaleWithLevels[]> {
  const levels =
    rows.length === 0
      ? []
      : await db
          .select()
          .from(scaleLevels)
          .where(
            inArray(
              scaleLevels.scaleId,
              rows.map((scale) => scale.id),
            ),
          )
          .orderBy(asc(scaleLevels.position));
  return rows.map((scale) => ({
    ...scale,
    levels: levels.filter((level) => level.scaleId === scale.id),
  }));
}
