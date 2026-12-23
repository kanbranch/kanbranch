import type { BoardChange } from "@kanbranch/core";
import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import {
  addAgent,
  hasTestDatabase,
  type Ids,
  seedBoard,
  seedCards,
  useRollbackClient,
} from "../testing";

interface HistoryEntryBody {
  readonly id: string;
  readonly at: string;
  readonly actor?: { id: string; name: string; kind: string };
  readonly change: BoardChange;
  readonly restorable: boolean;
}

async function history(
  client: InProcessClient,
  boardId: string,
  query = "",
): Promise<HistoryEntryBody[]> {
  const response = await client.get<{ items: HistoryEntryBody[] }>(
    `/boards/${boardId}/history${query}`,
  );
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body.items;
}

async function changes(client: InProcessClient, boardId: string): Promise<BoardChange[]> {
  return (await history(client, boardId)).map(({ change }) => change);
}

describe.skipIf(!hasTestDatabase)("history routes", () => {
  const withClient = useRollbackClient();

  it("records cards added, edited, moved and deleted, newest first, with who did it", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const [todo, doing] = columnIds;
      const [first = "", second = ""] = await seedCards(client, boardId, todo, ["Plan", "Build"]);
      const board = await client.get<{ scales: { priority: { levels: Ids[] } } }>(
        `/boards/${boardId}`,
      );
      const high = board.body.scales.priority.levels[2]?.id;
      const tag = await client.post<Ids>(`/workspaces/${workspaceId}/tags`, { name: "ui" });

      await client.patch(`/cards/${second}`, {
        title: "Build it",
        priorityId: high,
        tagIds: [tag.body.id],
        prerequisiteIds: [first],
      });
      await client.patch(`/cards/${second}`, { title: "Build it" });
      await client.post(`/cards/${first}/move`, { columnId: doing });
      await client.post(`/cards/${first}/move`, { columnId: doing });
      expect((await client.delete(`/cards/${first}`)).status).toBe(204);

      const entries = await history(client, boardId);
      expect(entries.map(({ actor }) => actor)).toEqual(
        entries.map(() => ({ id: client.userId, name: "Ada", kind: "person" })),
      );
      const plan = { id: first, number: 1, title: "Plan" };
      const build = { id: second, number: 2, title: "Build it" };
      expect(entries.map(({ change }) => change)).toEqual([
        { kind: "cardDeleted", card: plan },
        { kind: "cardMoved", card: plan, from: "To do", to: "In progress" },
        {
          kind: "cardEdited",
          card: build,
          edits: {
            title: { from: "Build", to: "Build it" },
            priority: { from: null, to: "High" },
            tags: { added: ["ui"], removed: [] },
            prerequisites: { added: [plan], removed: [] },
          },
        },
        { kind: "cardAdded", card: { ...build, title: "Build" }, column: "To do" },
        { kind: "cardAdded", card: plan, column: "To do" },
      ]);
    });
  });

  it("says which deleted cards can be restored, on their last delete only", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [plan = "", build = ""] = await seedCards(client, boardId, columnIds[0], [
        "Plan",
        "Build",
      ]);
      const restorable = async () =>
        (await history(client, boardId)).map(({ change, restorable }) => [change.kind, restorable]);

      await client.delete(`/cards/${plan}`);
      await client.delete(`/cards/${build}`);
      const added = [
        ["cardAdded", false],
        ["cardAdded", false],
      ];
      expect(await restorable()).toEqual([["cardDeleted", true], ["cardDeleted", true], ...added]);

      expect((await client.post(`/cards/${plan}/restore`)).status).toBe(201);
      expect(await restorable()).toEqual([
        ["cardRestored", false],
        ["cardDeleted", true],
        ["cardDeleted", false],
        ...added,
      ]);

      await client.delete(`/cards/${plan}`);
      expect(await restorable()).toEqual([
        ["cardDeleted", true],
        ["cardRestored", false],
        ["cardDeleted", true],
        ["cardDeleted", false],
        ...added,
      ]);
    });
  });

  it("records prerequisites linked and unlinked one at a time, with the rule they leave", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [first = "", second = ""] = await seedCards(client, boardId, columnIds[0], [
        "Plan",
        "Build",
      ]);
      const plan = { id: first, number: 1, title: "Plan" };
      const build = { id: second, number: 2, title: "Build" };
      const rule = { type: "any", conditions: [{ type: "cardDone", card: first }] };

      await client.put(`/cards/${second}/prerequisites/${first}`, {});
      await client.put(`/cards/${second}/prerequisites/${first}`, {});
      await client.patch(`/cards/${second}`, { unlockCondition: rule });
      await client.delete(`/cards/${second}/prerequisites/${first}`);

      expect((await changes(client, boardId)).slice(0, 3)).toEqual([
        {
          kind: "cardEdited",
          card: build,
          edits: {
            unlockCondition: { from: rule, to: { type: "all", conditions: [] } },
            prerequisites: { added: [], removed: [plan] },
          },
        },
        {
          kind: "cardEdited",
          card: build,
          edits: { unlockCondition: { from: null, to: rule } },
        },
        {
          kind: "cardEdited",
          card: build,
          edits: { prerequisites: { added: [plan], removed: [] } },
        },
      ]);
    });
  });

  it("records columns, settings and levels changed, but not reordering", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const column = await client.post<Ids>(`/boards/${boardId}/columns`, {
        name: "Review",
        category: "active",
        beforeId: columnIds[2],
      });
      await client.patch(`/columns/${column.body.id}`, { name: "QA", category: "done" });
      await client.post(`/columns/${column.body.id}/move`, { beforeId: columnIds[0] });
      await client.delete(`/columns/${column.body.id}`);
      await client.patch(`/boards/${boardId}`, { name: "Roadmap", lockPolicy: "warn" });
      await client.patch(`/boards/${boardId}`, { name: "Roadmap" });
      await client.put(`/boards/${boardId}/scales/priority`, {});
      await client.delete(`/boards/${boardId}/scales/priority`);

      expect(await changes(client, boardId)).toEqual([
        { kind: "boardLevelsChanged", scale: "priority", own: false },
        { kind: "boardLevelsChanged", scale: "priority", own: true },
        {
          kind: "boardEdited",
          name: { from: "Board", to: "Roadmap" },
          lockPolicy: { from: "block", to: "warn" },
        },
        { kind: "columnDeleted", column: "QA" },
        {
          kind: "columnEdited",
          column: "QA",
          name: { from: "Review", to: "QA" },
          category: { from: "active", to: "done" },
        },
        { kind: "columnAdded", column: "Review", category: "active" },
      ]);
    });
  });

  it("pages from the newest, and names agents", async () => {
    await withClient(async (client, { withToken }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const agent = await addAgent(client, workspaceId, "member", "Robot");
      const robot = withToken(agent.secret);
      await seedCards(client, boardId, columnIds[0], ["One", "Two"]);
      await seedCards(robot, boardId, columnIds[0], ["Three"]);

      const newest = await history(client, boardId, "?limit=2");
      expect(newest.map(({ change }) => change.kind === "cardAdded" && change.card.title)).toEqual([
        "Three",
        "Two",
      ]);
      expect(newest[0]?.actor).toEqual({ id: expect.any(String), name: "Robot", kind: "agent" });
      const older = await history(client, boardId, `?limit=2&before=${newest[1]?.id}`);
      expect(older.map(({ change }) => change.kind === "cardAdded" && change.card.title)).toEqual([
        "One",
      ]);
      expect((await client.get(`/boards/${boardId}/history?limit=0`)).status).toBe(400);
    });
  });
});
