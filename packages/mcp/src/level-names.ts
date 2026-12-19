import type { BoardDetail, CardScale } from "@kanbranch/api-client";
import { CARD_SCALES } from "@kanbranch/core";
import { z } from "zod";
import { levelNamesOf } from "./views";

/** Tool inputs naming a card's levels: a level name, null for none, or left out to keep it. */
export const levelNameInputs = {
  priority: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe("A priority level of the board, by name as get_board lists them, or null for none."),
  complexity: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe(
      "A complexity level of the board, by name as get_board lists them, or null for none.",
    ),
};

/** Level names a tool was given, per scale. */
export type LevelNames = Partial<Record<CardScale, string | null>>;

/** What the API takes for a card's levels. */
export interface LevelIds {
  priorityId?: string | null;
  complexityId?: string | null;
}

/** Whether a tool was given any level to set or clear. */
export function namesAnyLevel(names: LevelNames): boolean {
  return CARD_SCALES.some((kind) => names[kind] !== undefined);
}

/**
 * The level ids the board has for these names, matched without regard to case.
 *
 * @throws Error naming the board's levels if one of the names isn't among them.
 */
export function levelIdsByName(board: BoardDetail, names: LevelNames): LevelIds {
  const idOf = (kind: CardScale): string | null | undefined => {
    const name = names[kind];
    if (name === undefined || name === null) {
      return name;
    }
    const level = board.scales[kind].levels.find(
      (candidate) => candidate.name.toLowerCase() === name.toLowerCase(),
    );
    if (level === undefined) {
      const levels = levelNamesOf(board, kind);
      throw new Error(
        levels.length === 0
          ? `The board has no ${kind} levels.`
          : `"${name}" is not a ${kind} level of the board. Its levels, lowest first: ${levels.join(", ")}.`,
      );
    }
    return level.id;
  };
  const priorityId = idOf("priority");
  const complexityId = idOf("complexity");
  return {
    ...(priorityId === undefined ? {} : { priorityId }),
    ...(complexityId === undefined ? {} : { complexityId }),
  };
}
