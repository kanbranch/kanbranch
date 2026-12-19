import type { BoardDetail, CardScale, Level } from "@kanbranch/api-client";
import { LEVEL_FIELDS } from "@/boards/card-levels";

/** What putting a board back on its workspace's levels of a kind takes from its cards. */
export interface SharingLoss {
  /** The board's own levels that rate its cards and whose name the workspace's lack, lowest first. */
  readonly levels: readonly Level[];
  /** How many of its cards are rated with one of them, and so lose their level. */
  readonly cardCount: number;
}

/**
 * What `board`'s cards lose when it goes back to `shared`, its workspace's levels of `kind`.
 * Mirrors the API, which keeps a card's level when `shared` has one of the same name, whatever
 * its case.
 */
export function lossOnSharing(
  board: BoardDetail,
  kind: CardScale,
  shared: readonly Level[],
): SharingLoss {
  const sharedNames = new Set(shared.map((level) => level.name.toLowerCase()));
  const ratedIds = new Set(board.cards.map((card) => card[LEVEL_FIELDS[kind]]));
  const levels = board.scales[kind].levels.filter(
    (level) => ratedIds.has(level.id) && !sharedNames.has(level.name.toLowerCase()),
  );
  const lostIds = new Set(levels.map((level) => level.id));
  const cardCount = board.cards.filter((card) => {
    const levelId = card[LEVEL_FIELDS[kind]];
    return levelId !== null && lostIds.has(levelId);
  }).length;
  return { levels, cardCount };
}
