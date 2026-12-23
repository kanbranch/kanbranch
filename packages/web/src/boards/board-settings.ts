import type { LockPolicy } from "@kanbranch/core";

/** What a board update sends: only the settings that change. */
export interface BoardChanges {
  readonly name?: string;
  readonly lockPolicy?: LockPolicy;
}
