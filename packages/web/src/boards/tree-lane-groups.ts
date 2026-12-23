import type { BoardDetail, Card, CardScale, LevelColor } from "@kanbranch/api-client";
import {
  CATEGORY_TEXT,
  COLUMN_CATEGORIES,
  type ColumnCategory,
  SCALE_NAMES,
} from "@kanbranch/core";
import { LEVEL_FIELDS } from "./card-levels";
import type { LaneKind } from "./tree-arrangement";

/** The lane of the cards without what the lanes group by: tags, or a level. */
export const NO_LANE = "none";
/** The lane of the cards whose tags, two or more, no other card has together. */
export const SEVERAL_TAGS_LANE = "several";

/** The lanes of a tree arranged in lanes, and the cards in each. */
export interface TreeLanes {
  /**
   * Each lane's key, top to bottom: a column's id, a category, the ids of a set of tags joined by
   * commas, a level's id, `NO_LANE` or `SEVERAL_TAGS_LANE`.
   */
  readonly order: readonly string[];
  /** The lane of each card, by card id. */
  readonly of: Readonly<Record<string, string>>;
}

/** A tag or level a lane holds, by its id. */
export interface LaneDot {
  readonly id: string;
  readonly color: LevelColor;
}

/** What a lane shows above its cards. */
export interface LaneLabel {
  readonly name: string;
  /** The category of the lane's column, or the category itself. */
  readonly category?: ColumnCategory;
  /** The lane's tags or level, each to show as a dot in its color. */
  readonly dots: readonly LaneDot[];
}

/**
 * The lanes `board`'s cards go in by `by`, top to bottom: its columns in their order, the
 * categories in the workflow's, its tags by name, or the levels of a scale, lowest first. Cards
 * with the same tags share a lane, and those whose tags, two or more, no other card has go
 * together in `SEVERAL_TAGS_LANE`, last but for the cards without any, in `NO_LANE`, as are the
 * cards without a level.
 */
export function lanesOf(board: BoardDetail, by: LaneKind): TreeLanes {
  switch (by) {
    case "column":
      return {
        order: board.columns.map(({ id }) => id),
        of: lanesByCard(board, (card) => card.columnId),
      };
    case "category": {
      const categories = new Map(board.columns.map(({ id, category }) => [id, category]));
      return {
        order: COLUMN_CATEGORIES,
        of: lanesByCard(board, (card) => categories.get(card.columnId) ?? NO_LANE),
      };
    }
    case "tag":
      return tagLanes(board);
    case "priority":
    case "complexity":
      return levelLanes(board, by);
  }
}

/** What the lane `key` of `board`, in lanes by `by`, is called and marked with. */
export function laneLabel(board: BoardDetail, by: LaneKind, key: string): LaneLabel {
  switch (by) {
    case "column": {
      const column = board.columns.find(({ id }) => id === key);
      return { name: column?.name ?? "", category: column?.category, dots: [] };
    }
    case "category": {
      const category = COLUMN_CATEGORIES.find((candidate) => candidate === key);
      return category === undefined
        ? { name: "", dots: [] }
        : { name: CATEGORY_TEXT[category].label, category, dots: [] };
    }
    case "tag": {
      if (key === NO_LANE || key === SEVERAL_TAGS_LANE) {
        return { name: key === NO_LANE ? "No tags" : "Several tags", dots: [] };
      }
      const tagIds = key.split(",");
      const tags = board.tags.filter(({ id }) => tagIds.includes(id));
      return { name: tags.map(({ name }) => name).join(", "), dots: tags.map(dotOf) };
    }
    case "priority":
    case "complexity": {
      const level = board.scales[by].levels.find(({ id }) => id === key);
      return level === undefined
        ? { name: `No ${SCALE_NAMES[by].toLowerCase()}`, dots: [] }
        : { name: level.name, dots: [dotOf(level)] };
    }
  }
}

function dotOf({ id, color }: LaneDot): LaneDot {
  return { id, color };
}

function lanesByCard(board: BoardDetail, laneOf: (card: Card) => string): Record<string, string> {
  return Object.fromEntries(board.cards.map((card) => [card.id, laneOf(card)]));
}

function tagLanes(board: BoardDetail): TreeLanes {
  // A card's tags as the board lists them, by name, so the same tags make the same key.
  const tagSets = new Map(
    board.cards.map((card) => [
      card.id,
      board.tags.flatMap(({ id }, index) => (card.tagIds.includes(id) ? [index] : [])),
    ]),
  );
  const keyOf = (indexes: readonly number[]) =>
    indexes.map((index) => board.tags[index]?.id).join(",");
  const cardsWith = new Map<string, number>();
  for (const indexes of tagSets.values()) {
    const key = keyOf(indexes);
    cardsWith.set(key, (cardsWith.get(key) ?? 0) + 1);
  }
  const laneOf = (indexes: readonly number[]) => {
    const key = keyOf(indexes);
    if (indexes.length === 0) {
      return NO_LANE;
    }
    return indexes.length > 1 && cardsWith.get(key) === 1 ? SEVERAL_TAGS_LANE : key;
  };
  const shared = [...tagSets.values()]
    .filter((indexes) => {
      const lane = laneOf(indexes);
      return lane !== NO_LANE && lane !== SEVERAL_TAGS_LANE;
    })
    .toSorted(compareTagSets);
  return {
    order: [...new Set(shared.map(keyOf)), SEVERAL_TAGS_LANE, NO_LANE],
    of: lanesByCard(board, (card) => laneOf(tagSets.get(card.id) ?? [])),
  };
}

/** Orders sets of tags, each by where its tags are in a list by name, as their names read. */
function compareTagSets(one: readonly number[], other: readonly number[]): number {
  for (let index = 0; index < Math.min(one.length, other.length); index++) {
    const difference = (one[index] ?? 0) - (other[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return one.length - other.length;
}

function levelLanes(board: BoardDetail, kind: CardScale): TreeLanes {
  const levelIds = board.scales[kind].levels.map(({ id }) => id);
  return {
    order: [...levelIds, NO_LANE],
    of: lanesByCard(board, (card) => {
      const levelId = card[LEVEL_FIELDS[kind]];
      return levelId !== null && levelIds.includes(levelId) ? levelId : NO_LANE;
    }),
  };
}
