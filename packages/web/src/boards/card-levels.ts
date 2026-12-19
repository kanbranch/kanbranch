import type { BoardDetail, Card, CardScale, Level } from "@kanbranch/api-client";
import { CARD_SCALES, type CardRating } from "@kanbranch/core";

/** The card field holding its level of each scale. */
export const LEVEL_FIELDS = {
  priority: "priorityId",
  complexity: "complexityId",
} as const satisfies Record<CardScale, keyof Card>;

/** What each scale is called, for people. */
export const SCALE_NAMES: Readonly<Record<CardScale, string>> = {
  priority: "Priority",
  complexity: "Complexity",
};

/** The card's level id for each scale, or null for none. */
export function levelIdsOf(card: Card): Record<CardScale, string | null> {
  return { priority: card.priorityId, complexity: card.complexityId };
}

/** A level a card is rated with. */
export interface CardLevel {
  readonly kind: CardScale;
  readonly level: Level;
}

/**
 * The levels `card` is rated with, priority first. A level its board's scale no longer has, which
 * the next fetch clears, is left out.
 */
export function cardLevels(board: BoardDetail, card: Card): CardLevel[] {
  return CARD_SCALES.flatMap((kind) => {
    const levelId = card[LEVEL_FIELDS[kind]];
    const level = board.scales[kind].levels.find((candidate) => candidate.id === levelId);
    return level === undefined ? [] : [{ kind, level }];
  });
}

/** Where `card`'s levels sit on its board's scales, for ranking it. */
export function cardRating(board: BoardDetail, card: Card): CardRating {
  return Object.fromEntries(
    CARD_SCALES.flatMap((kind) => {
      const { levels } = board.scales[kind];
      const index = levels.findIndex((level) => level.id === card[LEVEL_FIELDS[kind]]);
      return index === -1 ? [] : [[kind, { index, count: levels.length }]];
    }),
  );
}
