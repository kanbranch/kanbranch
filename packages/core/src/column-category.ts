/**
 * Workflow stage every column belongs to, in workflow order. Unlock rules check the category,
 * never the column name, so users can rename, add and reorder columns without breaking any rule.
 */
export const COLUMN_CATEGORIES = ["not_started", "active", "done"] as const;

export type ColumnCategory = (typeof COLUMN_CATEGORIES)[number];

/** Whether `to` comes later in the workflow than `from`, e.g. `not_started` to `active`. */
export function advancesCategory(from: ColumnCategory, to: ColumnCategory): boolean {
  return COLUMN_CATEGORIES.indexOf(to) > COLUMN_CATEGORIES.indexOf(from);
}
