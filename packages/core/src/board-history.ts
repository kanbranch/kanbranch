import type { CardScale, LevelColor } from "./card-scales";
import type { ColumnCategory } from "./column-category";
import type { LockPolicy } from "./lock-policy";
import type { UnlockCondition } from "./unlock-condition";

/** A card as a change found it: its number, and its title then, which later edits leave alone. */
export interface CardAtChange {
  readonly id: string;
  readonly number: number;
  readonly title: string;
}

/** A value before and after a change. */
export interface ValueChange<Value> {
  readonly from: Value;
  readonly to: Value;
}

/** What a change added to a set and took out of it. */
export interface SetChange<Item> {
  readonly added: readonly Item[];
  readonly removed: readonly Item[];
}

/** What an edit changed on a card, each part left out when it stayed as it was. */
export interface CardEdits {
  readonly title?: ValueChange<string>;
  readonly description?: ValueChange<string>;
  readonly unlockCondition?: ValueChange<UnlockCondition | null>;
  /** Level names, or null for none. */
  readonly priority?: ValueChange<string | null>;
  readonly complexity?: ValueChange<string | null>;
  /** Tag names. */
  readonly tags?: SetChange<string>;
  readonly prerequisites?: SetChange<CardAtChange>;
}

/**
 * A change to a board, as its history keeps it: names as they were then, so that it reads the
 * same after later renames and deletions. Column names stand for their columns.
 */
export type BoardChange =
  | { readonly kind: "cardAdded"; readonly card: CardAtChange; readonly column: string }
  | { readonly kind: "cardEdited"; readonly card: CardAtChange; readonly edits: CardEdits }
  | {
      readonly kind: "cardMoved";
      readonly card: CardAtChange;
      readonly from: string;
      readonly to: string;
    }
  | { readonly kind: "cardDeleted"; readonly card: CardAtChange }
  | { readonly kind: "cardRestored"; readonly card: CardAtChange; readonly column: string }
  | { readonly kind: "columnAdded"; readonly column: string; readonly category: ColumnCategory }
  | {
      readonly kind: "columnEdited";
      readonly column: string;
      readonly name?: ValueChange<string>;
      readonly category?: ValueChange<ColumnCategory>;
    }
  | { readonly kind: "columnDeleted"; readonly column: string }
  | { readonly kind: "columnRestored"; readonly column: string }
  | {
      readonly kind: "boardEdited";
      readonly name?: ValueChange<string>;
      readonly lockPolicy?: ValueChange<LockPolicy>;
    }
  | {
      readonly kind: "boardLevelsChanged";
      readonly scale: CardScale;
      /** True when the board got levels of its own, false when it went back to the workspace's. */
      readonly own: boolean;
    }
  // Levels added, edited, moved and restored are the board's own: the workspace's are not the board's doing.
  | { readonly kind: "levelAdded"; readonly scale: CardScale; readonly level: string }
  | {
      readonly kind: "levelEdited";
      readonly scale: CardScale;
      readonly level: string;
      readonly name?: ValueChange<string>;
      readonly color?: ValueChange<LevelColor>;
    }
  | {
      readonly kind: "levelMoved";
      readonly scale: CardScale;
      readonly level: string;
      /** The level right above it now, or null for the highest. */
      readonly before: string | null;
    }
  | {
      readonly kind: "levelDeleted";
      readonly scale: CardScale;
      readonly level: string;
      /** False for a level of the workspace, which only boards with cards rated with it record. */
      readonly own: boolean;
      /** How many of the board's cards were rated with it. */
      readonly cardCount: number;
      /** The level those cards are rated with now, or null for none. */
      readonly cardsMovedTo: string | null;
    }
  | {
      readonly kind: "levelRestored";
      readonly scale: CardScale;
      readonly level: string;
      /** How many of the board's cards are rated with it again. */
      readonly cardCount: number;
    }
  /** A tag of the workspace, which only boards with cards that had it record. */
  | { readonly kind: "tagDeleted"; readonly tag: string; readonly cardCount: number };
