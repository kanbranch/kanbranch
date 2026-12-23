import type { BoardDetail, CardScale, Column, Level, Scale } from "@kanbranch/api-client";
import { LOCK_POLICY_TEXT, SCALE_NAMES } from "@kanbranch/core";
import type { LevelPlacement } from "@/levels/level-moves";
import type { BoardChanges } from "./board-settings";
import type { UndoStep } from "./board-undo";
import type { ColumnChanges, ColumnPlacement } from "./column-edits";

// The steps that take back changes to what a board is made of: its columns, its settings and
// the levels of its own. Those of its cards are in board-undo.ts.

/** What a level update sends: only what changes. */
export type LevelChanges = Partial<Pick<Level, "name" | "color">>;

/** The step that takes back adding `column`. */
export function columnAddingStep(column: Column): UndoStep {
  return {
    action: `adding the column ${column.name}`,
    transitions: [{ kind: "columnPresence", column, before: false, after: true }],
  };
}

/** The step that takes back deleting `columnId` from `board`. */
export function columnDeletingStep(board: BoardDetail, columnId: string): UndoStep | undefined {
  const column = board.columns.find(({ id }) => id === columnId);
  return (
    column && {
      action: `deleting the column ${column.name}`,
      transitions: [{ kind: "columnPresence", column, before: true, after: false }],
    }
  );
}

/** The step that takes back changing the name or category of a column of `board`. */
export function columnEditingStep(
  board: BoardDetail,
  columnId: string,
  changes: ColumnChanges,
): UndoStep | undefined {
  const column = board.columns.find(({ id }) => id === columnId);
  return (
    column && {
      action:
        changes.name === undefined
          ? `changing the column ${column.name}`
          : `renaming the column ${column.name} to ${changes.name}`,
      transitions: [
        { kind: "columnFields", columnId, before: valuesOf(column, changes), after: changes },
      ],
    }
  );
}

/** The step that takes back moving a column of `board` to `placement`. */
export function columnMovingStep(
  board: BoardDetail,
  { columnId, beforeId }: ColumnPlacement,
): UndoStep | undefined {
  const column = board.columns.find(({ id }) => id === columnId);
  return (
    column && {
      action: `moving the column ${column.name}`,
      transitions: [
        { kind: "columnPlace", columnId, before: nextOf(board.columns, columnId), after: beforeId },
      ],
    }
  );
}

/** The step that takes back changing the name or lock policy of `board`. */
export function boardEditingStep(board: BoardDetail, changes: BoardChanges): UndoStep {
  return {
    action:
      changes.lockPolicy === undefined
        ? `renaming the board to ${changes.name}`
        : `setting moving locked cards to ${LOCK_POLICY_TEXT[changes.lockPolicy].label}`,
    transitions: [{ kind: "boardFields", before: valuesOf(board, changes), after: changes }],
  };
}

/** The step that takes back giving the board `scale` of its own. */
export function scaleOwningStep(scale: Scale): UndoStep {
  return {
    action: `giving the board its own ${scaleText(scale.kind)} levels`,
    transitions: [{ kind: "ownScale", scale, before: false, after: true }],
  };
}

/** The step that takes back putting the board back on its workspace's levels instead of `scale`. */
export function scaleSharingStep(scale: Scale): UndoStep {
  return {
    action: `going back to the workspace's ${scaleText(scale.kind)} levels`,
    transitions: [{ kind: "ownScale", scale, before: true, after: false }],
  };
}

/** The step that takes back adding `level` to a board's own scale. */
export function levelAddingStep(scale: Scale, level: Level): UndoStep {
  return {
    action: `adding the ${scaleText(scale.kind)} level ${level.name}`,
    transitions: [{ kind: "levelPresence", scale: scale.kind, level, before: false, after: true }],
  };
}

/**
 * The step that takes back deleting `levelId` from a board's own scale, whose cards went to the
 * level `cardsMovedTo`, or to none.
 */
export function levelDeletingStep(
  scale: Scale,
  levelId: string,
  cardsMovedTo: string | null,
): UndoStep | undefined {
  const level = scale.levels.find(({ id }) => id === levelId);
  return (
    level && {
      action: `deleting the ${scaleText(scale.kind)} level ${level.name}`,
      transitions: [
        {
          kind: "levelPresence",
          scale: scale.kind,
          level,
          cardsMovedTo,
          before: true,
          after: false,
        },
      ],
    }
  );
}

/** The step that takes back renaming or recoloring a level of a board's own scale. */
export function levelEditingStep(
  scale: Scale,
  levelId: string,
  changes: LevelChanges,
): UndoStep | undefined {
  const level = scale.levels.find(({ id }) => id === levelId);
  return (
    level && {
      action:
        changes.name === undefined
          ? `changing the color of the ${scaleText(scale.kind)} level ${level.name}`
          : `renaming the ${scaleText(scale.kind)} level ${level.name} to ${changes.name}`,
      transitions: [
        {
          kind: "levelFields",
          scale: scale.kind,
          levelId,
          before: valuesOf(level, changes),
          after: changes,
        },
      ],
    }
  );
}

/** The step that takes back moving a level of a board's own scale to `placement`. */
export function levelMovingStep(
  scale: Scale,
  { levelId, beforeId }: LevelPlacement,
): UndoStep | undefined {
  const level = scale.levels.find(({ id }) => id === levelId);
  return (
    level && {
      action: `moving the ${scaleText(scale.kind)} level ${level.name}`,
      transitions: [
        {
          kind: "levelPlace",
          scale: scale.kind,
          levelId,
          before: nextOf(scale.levels, levelId),
          after: beforeId,
        },
      ],
    }
  );
}

/** The id of the item right after `id`, or undefined for the last. */
export function nextOf(items: readonly { readonly id: string }[], id: string): string | undefined {
  return items[items.findIndex((item) => item.id === id) + 1]?.id;
}

/** Whether `item` has each of the values `fields` gives. */
export function hasValues<Fields extends object>(item: Fields, fields: Fields): boolean {
  return Object.entries(fields).every(([key, value]) => item[key as keyof Fields] === value);
}

/** The values `item` has for the keys of `fields`. */
function valuesOf<Fields extends object>(item: Required<Fields>, fields: Fields): Fields {
  return Object.fromEntries(
    Object.keys(fields).map((key) => [key, item[key as keyof Fields]]),
  ) as Fields;
}

function scaleText(kind: CardScale): string {
  return SCALE_NAMES[kind].toLowerCase();
}
