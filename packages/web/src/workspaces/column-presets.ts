import type { ColumnPreset } from "@kanbranch/api-client";
import {
  COLUMN_CATEGORIES,
  type ColumnCategory,
  DEFAULT_BOARD_COLUMNS,
  MAX_PRESET_COLUMNS,
} from "@kanbranch/core";
import { MAX_NAME_LENGTH } from "@/components/name-form";

/** A column of the preset as the panel lists it, with a key that follows it as it moves. */
export interface PresetRow extends ColumnPreset {
  readonly key: string;
}

let lastKey = 0;

/** `columns` as rows, each under a new key. */
export function presetRows(columns: readonly ColumnPreset[]): PresetRow[] {
  return columns.map(({ name, category }) => {
    lastKey += 1;
    return { key: `column-${lastKey}`, name, category };
  });
}

/** What the API takes for `rows`. */
export function presetOf(rows: readonly ColumnPreset[]): ColumnPreset[] {
  return rows.map(({ name, category }) => ({ name, category }));
}

/** Whether `a` and `b` hold the same columns in the same order. */
export function samePreset(a: readonly ColumnPreset[], b: readonly ColumnPreset[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (column, index) => column.name === b[index]?.name && column.category === b[index]?.category,
    )
  );
}

/** Whether `columns` are the ones new boards start with when a workspace chose none. */
export function isDefaultPreset(columns: readonly ColumnPreset[]): boolean {
  return samePreset(columns, DEFAULT_BOARD_COLUMNS);
}

/** The names of `columns`, in order, as a line of text. */
export function presetSummary(columns: readonly ColumnPreset[]): string {
  return columns.map(({ name }) => name).join(", ");
}

/** `columns` as the JSON the panel shows, edits and copies: a line for each. */
export function presetJson(columns: readonly ColumnPreset[]): string {
  const lines = columns.map(
    ({ name, category }) =>
      `  { "name": ${JSON.stringify(name)}, "category": ${JSON.stringify(category)} }`,
  );
  return `[\n${lines.join(",\n")}\n]`;
}

export type PresetParse =
  | { readonly columns: ColumnPreset[]; readonly problem?: undefined }
  | { readonly columns?: undefined; readonly problem: string };

/**
 * The columns `text` lists, as the API takes them, with their names trimmed, or what keeps it
 * from listing them, in words. Mirrors the API's checks.
 */
export function parsePreset(text: string): PresetParse {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { problem: "This isn't valid JSON." };
  }
  if (!Array.isArray(value)) {
    return { problem: 'Write a list of columns, like [{ "name": "To do", ... }].' };
  }
  if (value.length === 0) {
    return { problem: "List at least one column." };
  }
  if (value.length > MAX_PRESET_COLUMNS) {
    return { problem: `List at most ${MAX_PRESET_COLUMNS} columns.` };
  }
  const columns: ColumnPreset[] = [];
  for (const [index, item] of value.entries()) {
    const column = presetColumn(item);
    if (typeof column === "string") {
      return { problem: `Column ${index + 1}: ${column}` };
    }
    columns.push(column);
  }
  return { columns };
}

/** `item` as a column, or what is wrong with it. */
function presetColumn(item: unknown): ColumnPreset | string {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return 'write it as { "name": ..., "category": ... }.';
  }
  const { name, category, ...rest } = item as Record<string, unknown>;
  const unknownField = Object.keys(rest)[0];
  if (unknownField !== undefined) {
    return `"${unknownField}" isn't a column's field; it has a name and a category.`;
  }
  if (typeof name !== "string" || name.trim() === "") {
    return "give it a name.";
  }
  if (name.trim().length > MAX_NAME_LENGTH) {
    return `keep its name to ${MAX_NAME_LENGTH} characters.`;
  }
  const knownCategory = COLUMN_CATEGORIES.find((candidate) => candidate === category);
  if (knownCategory === undefined) {
    return `its category is one of ${COLUMN_CATEGORIES.join(", ")}.`;
  }
  return { name: name.trim(), category: knownCategory };
}

/**
 * `rows` with a column named `name` added, of the in-progress category, after the others of
 * it: before the first column of a later category, so it lands ahead of "Done".
 */
export function withPresetColumn(rows: readonly PresetRow[], name: string): PresetRow[] {
  const category: ColumnCategory = "active";
  const rank = COLUMN_CATEGORIES.indexOf(category);
  const later = rows.findIndex((row) => COLUMN_CATEGORIES.indexOf(row.category) > rank);
  const at = later === -1 ? rows.length : later;
  const [added] = presetRows([{ name, category }]) as [PresetRow];
  return rows.toSpliced(at, 0, added);
}

/** `rows` with the one under `key` changed. */
export function withPresetChange(
  rows: readonly PresetRow[],
  key: string,
  change: Partial<ColumnPreset>,
): PresetRow[] {
  return rows.map((row) => (row.key === key ? { ...row, ...change } : row));
}

/** `rows` with the one under `key` one place earlier (-1) or later (1), unless at that end. */
export function withPresetMoved(
  rows: readonly PresetRow[],
  key: string,
  offset: -1 | 1,
): PresetRow[] {
  const index = rows.findIndex((row) => row.key === key);
  const target = index + offset;
  const row = rows[index];
  if (row === undefined || target < 0 || target >= rows.length) {
    return [...rows];
  }
  return rows.toSpliced(index, 1).toSpliced(target, 0, row);
}

/** `rows` without the one under `key`. */
export function withoutPresetColumn(rows: readonly PresetRow[], key: string): PresetRow[] {
  return rows.filter((row) => row.key !== key);
}
