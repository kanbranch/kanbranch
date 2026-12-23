import type { BoardDetail, Card, UnlockCondition } from "@kanbranch/api-client";

// A small board for tests, shaped like the API's answer:
// Design (done) <- Build the API (doing), Write the docs (to do) <- Launch (default rule),
// and Beta, which needs either of the two through a custom rule.

const TIMESTAMPS = { createdAt: "2026-12-06T00:00:00.000Z", updatedAt: "2026-12-06T00:00:00.000Z" };

export const IDS = {
  workspace: "01900000-0000-7000-8000-000000000001",
  board: "01900000-0000-7000-8000-000000000002",
  todo: "01900000-0000-7000-8000-000000000003",
  doing: "01900000-0000-7000-8000-000000000004",
  done: "01900000-0000-7000-8000-000000000005",
  design: "01900000-0000-7000-8000-000000000006",
  api: "01900000-0000-7000-8000-000000000007",
  docs: "01900000-0000-7000-8000-000000000008",
  launch: "01900000-0000-7000-8000-000000000009",
  beta: "01900000-0000-7000-8000-00000000000a",
  priorities: "01900000-0000-7000-8000-00000000000c",
  complexities: "01900000-0000-7000-8000-00000000000d",
  low: "01900000-0000-7000-8000-000000000010",
  high: "01900000-0000-7000-8000-000000000011",
  small: "01900000-0000-7000-8000-000000000012",
  large: "01900000-0000-7000-8000-000000000013",
  bug: "01900000-0000-7000-8000-000000000014",
  ui: "01900000-0000-7000-8000-000000000015",
} as const;

function card(
  id: string,
  number: number,
  title: string,
  columnId: string,
  position: string,
  locked: boolean,
  unlockCondition: UnlockCondition | null = null,
): Card {
  return {
    id,
    number,
    boardId: IDS.board,
    columnId,
    title,
    description: `About ${title}.`,
    position,
    arrivedAt: TIMESTAMPS.createdAt,
    unlockCondition,
    locked,
    revision: `revision-${number}`,
    priorityId: null,
    complexityId: null,
    treeSpot: null,
    tagIds: [],
    createdBy: null,
    updatedBy: null,
    ...TIMESTAMPS,
  };
}

export function fixtureBoard(): BoardDetail {
  return {
    id: IDS.board,
    workspaceId: IDS.workspace,
    name: "Launch plan",
    lockPolicy: "block",
    ...TIMESTAMPS,
    lastActivityAt: TIMESTAMPS.updatedAt,
    columns: [
      {
        id: IDS.todo,
        boardId: IDS.board,
        name: "To do",
        category: "not_started",
        position: "a0",
        ...TIMESTAMPS,
      },
      {
        id: IDS.doing,
        boardId: IDS.board,
        name: "Doing",
        category: "active",
        position: "a1",
        ...TIMESTAMPS,
      },
      {
        id: IDS.done,
        boardId: IDS.board,
        name: "Done",
        category: "done",
        position: "a2",
        ...TIMESTAMPS,
      },
    ],
    cards: [
      card(IDS.docs, 3, "Write the docs", IDS.todo, "a0", false),
      card(IDS.launch, 4, "Launch", IDS.todo, "a1", true),
      card(IDS.beta, 5, "Beta", IDS.todo, "a2", true, {
        type: "any",
        conditions: [
          { type: "cardDone", card: IDS.api },
          { type: "cardDone", card: IDS.docs },
        ],
      }),
      card(IDS.api, 2, "Build the API", IDS.doing, "a0", false),
      card(IDS.design, 1, "Design", IDS.done, "a0", false),
    ],
    dependencies: [
      { prerequisiteId: IDS.design, dependentId: IDS.api },
      { prerequisiteId: IDS.design, dependentId: IDS.docs },
      { prerequisiteId: IDS.api, dependentId: IDS.launch },
      { prerequisiteId: IDS.docs, dependentId: IDS.launch },
      { prerequisiteId: IDS.api, dependentId: IDS.beta },
      { prerequisiteId: IDS.docs, dependentId: IDS.beta },
    ],
    scales: {
      priority: {
        id: IDS.priorities,
        kind: "priority",
        boardId: null,
        levels: [
          { id: IDS.low, name: "Low", color: "gray", position: "a0" },
          { id: IDS.high, name: "High", color: "orange", position: "a1" },
        ],
      },
      complexity: {
        id: IDS.complexities,
        kind: "complexity",
        boardId: null,
        levels: [
          { id: IDS.small, name: "S", color: "gray", position: "a0" },
          { id: IDS.large, name: "L", color: "gray", position: "a1" },
        ],
      },
    },
    tags: [
      { id: IDS.bug, name: "bug", color: "red" },
      { id: IDS.ui, name: "UI", color: "blue" },
    ],
    contributors: [],
  };
}
