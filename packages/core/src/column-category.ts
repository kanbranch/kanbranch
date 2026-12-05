/**
 * Workflow stage every column belongs to. Unlock rules check the category, never the column
 * name, so users can rename, add and reorder columns without breaking any rule.
 */
export const COLUMN_CATEGORIES = ["not_started", "active", "done"] as const;

export type ColumnCategory = (typeof COLUMN_CATEGORIES)[number];
