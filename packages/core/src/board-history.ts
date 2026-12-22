import type { CardScale } from "./card-scales";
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
    };
