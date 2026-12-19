import type { CardScale, UnlockCondition } from "@kanbranch/core";
import type { InProcessClient, InProcessResponse } from "./in-process-client";

interface Created {
  readonly id: string;
}

interface CreatedBoard extends Created {
  readonly columns: { id: string; name: string }[];
  readonly scales: Record<CardScale, { levels: { id: string; name: string }[] }>;
}

type DefaultColumn = "To do" | "In progress" | "Done";

interface DemoCard {
  readonly title: string;
  readonly column: DefaultColumn;
  readonly requires?: readonly string[];
  /** Level names of the workspace's default scales. */
  readonly priority?: string;
  readonly complexity?: string;
  /** Custom rule over the required cards, by title. Leave out for the default rule. */
  readonly rule?: (cardId: (title: string) => string) => UnlockCondition;
}

/** A launch plan: two cards done, one in progress, the rest waiting on them. */
const DEMO_CARDS: readonly DemoCard[] = [
  { title: "Write the spec", column: "Done" },
  { title: "Set up the repository", column: "Done" },
  {
    title: "Build the API",
    column: "In progress",
    requires: ["Write the spec", "Set up the repository"],
    priority: "High",
    complexity: "L",
  },
  {
    title: "Write the docs",
    column: "To do",
    requires: ["Write the spec"],
    priority: "Medium",
    complexity: "S",
  },
  {
    title: "Build the web app",
    column: "To do",
    requires: ["Build the API"],
    priority: "High",
    complexity: "XL",
  },
  {
    title: "Beta test",
    column: "To do",
    requires: ["Build the web app", "Write the docs"],
    priority: "Urgent",
  },
  {
    title: "Announce the beta",
    column: "To do",
    requires: ["Write the docs", "Beta test"],
    rule: (cardId) => ({
      type: "any",
      conditions: [
        { type: "cardDone", card: cardId("Write the docs") },
        { type: "cardDone", card: cardId("Beta test") },
      ],
    }),
  },
  { title: "Launch", column: "To do", requires: ["Beta test"] },
];

/**
 * Creates a workspace with a demo board whose cards unlock as their prerequisites get done.
 * Goes through the API like any client, so it also exercises the routes.
 *
 * @throws Error naming the request that failed, if the API refuses one.
 */
export async function createDemoBoard(
  client: InProcessClient,
): Promise<{ workspaceId: string; boardId: string }> {
  const workspace = await expectStatus(201, "Create workspace", () =>
    client.post<Created>("/workspaces", { name: "Demo" }),
  );
  const board = await expectStatus(201, "Create board", () =>
    client.post<CreatedBoard>(`/workspaces/${workspace.id}/boards`, { name: "Launch plan" }),
  );
  const levelId = (kind: CardScale, name: string | undefined): string | undefined => {
    if (name === undefined) {
      return undefined;
    }
    const level = board.scales[kind].levels.find((candidate) => candidate.name === name);
    if (level === undefined) {
      throw new Error(`The demo workspace has no ${kind} level "${name}".`);
    }
    return level.id;
  };

  const columnIds = new Map(board.columns.map((column) => [column.name, column.id]));
  const cardIds = new Map<string, string>();
  const cardId = (title: string): string => {
    const id = cardIds.get(title);
    if (id === undefined) {
      throw new Error(`Demo card "${title}" is used before it is created.`);
    }
    return id;
  };

  for (const card of DEMO_CARDS) {
    const created = await expectStatus(201, `Create card "${card.title}"`, () =>
      client.post<Created>(`/boards/${board.id}/cards`, {
        title: card.title,
        columnId: columnIds.get(card.column),
        priorityId: levelId("priority", card.priority),
        complexityId: levelId("complexity", card.complexity),
      }),
    );
    cardIds.set(card.title, created.id);
    for (const prerequisite of card.requires ?? []) {
      await expectStatus(201, `Make "${card.title}" require "${prerequisite}"`, () =>
        client.put(`/cards/${created.id}/prerequisites/${cardId(prerequisite)}`),
      );
    }
    const { rule } = card;
    if (rule !== undefined) {
      await expectStatus(200, `Set the rule of "${card.title}"`, () =>
        client.patch(`/cards/${created.id}`, { unlockCondition: rule(cardId) }),
      );
    }
  }

  return { workspaceId: workspace.id, boardId: board.id };
}

async function expectStatus<Body>(
  expected: number,
  action: string,
  send: () => Promise<InProcessResponse<Body>>,
): Promise<Body> {
  const response = await send();
  if (response.status !== expected) {
    throw new Error(
      `${action} answered ${response.status} instead of ${expected}: ${JSON.stringify(response.body)}`,
    );
  }
  return response.body;
}
