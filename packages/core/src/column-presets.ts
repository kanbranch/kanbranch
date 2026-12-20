import type { ColumnCategory } from "./column-category";

/** A column a new board starts with. */
export interface ColumnPreset {
  readonly name: string;
  readonly category: ColumnCategory;
}

/** The columns new boards start with in workspaces that haven't chosen their own. */
export const DEFAULT_BOARD_COLUMNS: readonly ColumnPreset[] = [
  { name: "To do", category: "not_started" },
  { name: "In progress", category: "active" },
  { name: "Done", category: "done" },
];

/** The most columns a workspace may have its new boards start with. */
export const MAX_PRESET_COLUMNS = 20;
