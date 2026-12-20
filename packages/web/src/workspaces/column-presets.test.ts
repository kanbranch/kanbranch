import { DEFAULT_BOARD_COLUMNS } from "@kanbranch/core";
import { describe, expect, it } from "vitest";
import {
  isDefaultPreset,
  parsePreset,
  presetJson,
  presetOf,
  presetRows,
  presetSummary,
  withoutPresetColumn,
  withPresetChange,
  withPresetColumn,
  withPresetMoved,
} from "./column-presets";

const names = (rows: readonly { name: string }[]) => rows.map(({ name }) => name);

describe("parsePreset", () => {
  it("reads the columns, names trimmed", () => {
    expect(parsePreset('[{ "name": " Ideas ", "category": "not_started" }]')).toEqual({
      columns: [{ name: "Ideas", category: "not_started" }],
    });
  });

  it("shows a line for each column", () => {
    expect(presetJson([{ name: 'Say "hi"', category: "active" }])).toBe(
      '[\n  { "name": "Say \\"hi\\"", "category": "active" }\n]',
    );
  });

  it("reads back the JSON it shows", () => {
    expect(parsePreset(presetJson(DEFAULT_BOARD_COLUMNS))).toEqual({
      columns: DEFAULT_BOARD_COLUMNS,
    });
  });

  it.each([
    ["[", "This isn't valid JSON."],
    ['{ "name": "To do" }', 'Write a list of columns, like [{ "name": "To do", ... }].'],
    ["[]", "List at least one column."],
    [
      JSON.stringify(Array.from({ length: 21 }, () => ({ name: "A", category: "done" }))),
      "List at most 20 columns.",
    ],
    ['["To do"]', 'Column 1: write it as { "name": ..., "category": ... }.'],
    [
      '[{ "name": "A", "category": "done" }, { "name": " ", "category": "done" }]',
      "Column 2: give it a name.",
    ],
    [
      `[{ "name": "${"x".repeat(201)}", "category": "done" }]`,
      "Column 1: keep its name to 200 characters.",
    ],
    [
      '[{ "name": "A", "category": "finished" }]',
      "Column 1: its category is one of not_started, active, done.",
    ],
    [
      '[{ "name": "A", "category": "done", "color": "red" }]',
      `Column 1: "color" isn't a column's field; it has a name and a category.`,
    ],
  ])("says what is wrong with %s", (text, problem) => {
    expect(parsePreset(text)).toEqual({ problem });
  });
});

describe("preset rows", () => {
  it("adds a column in progress ahead of the done ones", () => {
    const rows = withPresetColumn(presetRows(DEFAULT_BOARD_COLUMNS), "Review");
    expect(presetOf(rows)).toEqual([
      { name: "To do", category: "not_started" },
      { name: "In progress", category: "active" },
      { name: "Review", category: "active" },
      { name: "Done", category: "done" },
    ]);
    expect(new Set(rows.map(({ key }) => key)).size).toBe(4);
  });

  it("adds a column last when none comes later", () => {
    const rows = presetRows([{ name: "To do", category: "not_started" }]);
    expect(names(withPresetColumn(rows, "Doing"))).toEqual(["To do", "Doing"]);
  });

  it("moves, changes and removes a column by its key", () => {
    const rows = presetRows(DEFAULT_BOARD_COLUMNS);
    const [todo, doing, done] = rows.map(({ key }) => key) as [string, string, string];

    expect(names(withPresetMoved(rows, doing, -1))).toEqual(["In progress", "To do", "Done"]);
    expect(names(withPresetMoved(rows, doing, 1))).toEqual(["To do", "Done", "In progress"]);
    expect(names(withPresetMoved(rows, todo, -1))).toEqual(names(rows));
    expect(names(withPresetMoved(rows, done, 1))).toEqual(names(rows));
    expect(withPresetChange(rows, done, { name: "Shipped" })[2]).toEqual({
      key: done,
      name: "Shipped",
      category: "done",
    });
    expect(names(withoutPresetColumn(rows, todo))).toEqual(["In progress", "Done"]);
  });

  it("names the columns in a line", () => {
    expect(presetSummary(DEFAULT_BOARD_COLUMNS)).toBe("To do, In progress, Done");
  });

  it("tells the default columns apart", () => {
    const rows = presetRows(DEFAULT_BOARD_COLUMNS);
    expect(isDefaultPreset(rows)).toBe(true);
    expect(isDefaultPreset(withPresetMoved(rows, rows[0]?.key ?? "", 1))).toBe(false);
  });
});
