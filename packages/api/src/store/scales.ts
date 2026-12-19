import { CARD_SCALES, type CardScale, DEFAULT_LEVELS } from "@kanbranch/core";
import { type Database, scaleLevels, scales } from "@kanbranch/db";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { withSequentialPositions } from "../positions";

export type ScaleRow = typeof scales.$inferSelect;
export type LevelRow = typeof scaleLevels.$inferSelect;

/** A scale with its levels, lowest first. */
export interface ScaleWithLevels extends ScaleRow {
  readonly levels: LevelRow[];
}

/** The scales a board's cards are rated on, one per kind. */
export type BoardScales = Readonly<Record<CardScale, ScaleWithLevels>>;

/** Gives a new workspace a scale of each kind with the default levels. */
export async function insertDefaultScales(db: Database, workspaceId: string): Promise<void> {
  const created = await db
    .insert(scales)
    .values(CARD_SCALES.map((kind) => ({ workspaceId, kind })))
    .returning();
  await db
    .insert(scaleLevels)
    .values(
      created.flatMap((scale) =>
        withSequentialPositions(DEFAULT_LEVELS[scale.kind].map((name) => ({ name }))).map(
          (level) => ({ ...level, workspaceId, scaleId: scale.id }),
        ),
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
  const levels =
    candidates.length === 0
      ? []
      : await db
          .select()
          .from(scaleLevels)
          .where(
            inArray(
              scaleLevels.scaleId,
              candidates.map((scale) => scale.id),
            ),
          )
          .orderBy(asc(scaleLevels.position));

  function scaleOf(kind: CardScale): ScaleWithLevels {
    const ofKind = candidates.filter((scale) => scale.kind === kind);
    const chosen = ofKind.find((scale) => scale.boardId !== null) ?? ofKind[0];
    if (chosen === undefined) {
      throw new Error(`Workspace ${board.workspaceId} has no ${kind} scale.`);
    }
    return { ...chosen, levels: levels.filter((level) => level.scaleId === chosen.id) };
  }

  return { priority: scaleOf("priority"), complexity: scaleOf("complexity") };
}
