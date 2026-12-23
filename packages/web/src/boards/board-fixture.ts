import type {
  BoardDetail,
  BoardSummary,
  Card,
  CardScale,
  Column,
  Scale,
} from "@kanbranch/api-client";
import { DEFAULT_LEVELS } from "@kanbranch/core";

// Test data shaped like the API's board detail.

const TIMESTAMPS = { createdAt: "2026-12-06T10:00:00.000Z", updatedAt: "2026-12-06T10:00:00.000Z" };
const BOARD_ID = "board";

function column(id: string, name: string, category: Column["category"], position: string): Column {
  return { id, boardId: BOARD_ID, name, category, position, ...TIMESTAMPS };
}

/** The workspace's scale of `kind` with the default levels, each level's id its name in lowercase. */
function scale(kind: CardScale): Scale {
  return {
    id: `${kind}-scale`,
    kind,
    boardId: null,
    levels: DEFAULT_LEVELS[kind].map(({ name, color }, index) => ({
      id: name.toLowerCase(),
      name,
      color,
      position: `a${index}`,
    })),
  };
}

function card(
  id: string,
  number: number,
  columnId: string,
  position: string,
  fields: Partial<Card> = {},
): Card {
  return {
    id,
    number,
    boardId: BOARD_ID,
    columnId,
    title: id,
    description: "",
    position,
    arrivedAt: TIMESTAMPS.createdAt,
    unlockCondition: null,
    locked: false,
    revision: `revision-${id}`,
    priorityId: null,
    complexityId: null,
    tagIds: [],
    treeSpot: null,
    createdBy: null,
    updatedBy: null,
    ...TIMESTAMPS,
    ...fields,
  };
}

/**
 * To do: "docs" (waits on "spec"), "launch" (any of "docs" or "api").
 * In progress: "api" (waits on "spec" and "repo").
 * Done: "spec". Archive (done): nothing. "repo" is in To do, so "api" shows locked.
 * The default levels, priorities Low to Urgent and complexities XS to XL, with ids such as "high"
 * and "xs". The workspace's tags "bug" and "UI", with ids "bug" and "ui", which no card has.
 */
export function fixtureBoard(): BoardDetail {
  return {
    id: BOARD_ID,
    workspaceId: "workspace",
    name: "Launch plan",
    lockPolicy: "block",
    ...TIMESTAMPS,
    lastActivityAt: TIMESTAMPS.updatedAt,
    columns: [
      column("todo", "To do", "not_started", "a0"),
      column("doing", "In progress", "active", "a1"),
      column("done", "Done", "done", "a2"),
      column("archive", "Archive", "done", "a3"),
    ],
    cards: [
      card("spec", 1, "done", "a0", { title: "Write the spec" }),
      card("api", 2, "doing", "a0", { title: "Build the API", locked: true }),
      card("repo", 3, "todo", "a0", { title: "Set up the repository" }),
      card("docs", 4, "todo", "a1", { title: "Write the docs", description: "User guide." }),
      card("launch", 5, "todo", "a2", {
        title: "Launch",
        locked: true,
        unlockCondition: {
          type: "any",
          conditions: [
            { type: "cardDone", card: "docs" },
            { type: "cardDone", card: "api" },
          ],
        },
      }),
    ],
    dependencies: [
      { prerequisiteId: "spec", dependentId: "api" },
      { prerequisiteId: "repo", dependentId: "api" },
      { prerequisiteId: "spec", dependentId: "docs" },
      { prerequisiteId: "docs", dependentId: "launch" },
      { prerequisiteId: "api", dependentId: "launch" },
    ],
    scales: {
      priority: scale("priority"),
      complexity: scale("complexity"),
    },
    tags: [
      { id: "bug", name: "bug", color: "red" },
      { id: "ui", name: "UI", color: "blue" },
    ],
    contributors: [],
  };
}

/** The same board as the API lists it in its workspace, with how much it holds. */
export function fixtureBoardSummary(): BoardSummary {
  const { columns, cards, dependencies: _dependencies, scales: _scales, ...board } = fixtureBoard();
  const doneColumns = new Set(
    columns.filter(({ category }) => category === "done").map(({ id }) => id),
  );
  return {
    ...board,
    columnCount: columns.length,
    cardCount: cards.length,
    doneCardCount: cards.filter(({ columnId }) => doneColumns.has(columnId)).length,
  };
}
