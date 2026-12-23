/**
 * Workflow stage every column belongs to, in workflow order. Unlock rules check the category,
 * never the column name, so users can rename, add and reorder columns without breaking any rule.
 */
export const COLUMN_CATEGORIES = ["not_started", "active", "done"] as const;

export type ColumnCategory = (typeof COLUMN_CATEGORIES)[number];

/** Each category in words for people. */
export const CATEGORY_TEXT: Readonly<Record<ColumnCategory, { label: string; detail: string }>> = {
  not_started: { label: "Not started", detail: "Cards here haven't begun." },
  active: { label: "In progress", detail: "Cards here are being worked on." },
  done: {
    label: "Done",
    detail: "Cards here count as done, which unlocks the cards waiting on them.",
  },
};

/** Whether `to` comes later in the workflow than `from`, e.g. `not_started` to `active`. */
export function advancesCategory(from: ColumnCategory, to: ColumnCategory): boolean {
  return COLUMN_CATEGORIES.indexOf(to) > COLUMN_CATEGORIES.indexOf(from);
}
