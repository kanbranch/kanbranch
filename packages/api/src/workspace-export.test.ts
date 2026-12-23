import type { BoardChange } from "@kanbranch/core";
import { historyEntries } from "@kanbranch/db";
import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  addAgent,
  addMember,
  hasTestDatabase,
  type Ids,
  seedBoard,
  seedCards,
  useRollbackClient,
} from "./testing";
import { type WorkspaceExport, workspaceExportSchema } from "./workspace-export";

const ADA = { name: "Ada", kind: "person" };

describe.skipIf(!hasTestDatabase)("workspace export", () => {
  const withClient = useRollbackClient();

  it("holds the workspace's boards, cards and history, by names and numbers", async () => {
    await withClient(async (client, session) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client, "Launch");
      const [todo, doing] = columnIds;
      const [plan = "", build = ""] = await seedCards(client, boardId, todo, ["Plan", "Build"]);
      await client.patch(`/workspaces/${workspaceId}`, { description: "Our *launch*." });
      await client.post(`/workspaces/${workspaceId}/tags`, { name: "ui", color: "teal" });
      const tags = await client.get<{ items: Ids[] }>(`/workspaces/${workspaceId}/tags`);
      const own = await client.put<{ levels: Ids[] }>(`/boards/${boardId}/scales/priority`, {});
      expect(own.status, JSON.stringify(own.body)).toBeLessThan(300);
      const board = await client.get<{ scales: { priority: { levels: Ids[] } } }>(
        `/boards/${boardId}`,
      );
      const robot = await addAgent(client, workspaceId, "member");
      const edit = await session.withToken(robot.secret).patch(`/cards/${build}`, {
        description: "Do it",
        priorityId: board.body.scales.priority.levels[2]?.id,
        tagIds: tags.body.items.map(({ id }) => id),
        prerequisiteIds: [plan],
        unlockCondition: { type: "any", conditions: [{ type: "cardDone", card: plan }] },
      });
      expect(edit.status, JSON.stringify(edit.body)).toBe(200);
      await client.post(`/cards/${plan}/move`, { columnId: doing });

      const response = await client.get<WorkspaceExport>(`/workspaces/${workspaceId}/export`);

      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const file = response.body;
      expect(workspaceExportSchema.parse(file)).toEqual(file);
      expect(file).toMatchObject({
        format: "kanbranch-workspace",
        version: 1,
        workspace: {
          name: "Launch workspace",
          description: "Our *launch*.",
          lastCardNumber: 2,
          newBoardColumns: null,
          tags: [{ name: "ui", color: "teal" }],
        },
      });
      expect(file.workspace.levels.priority.map(({ name }) => name)).toContain("High");
      expect(file.boards).toHaveLength(1);
      const [exported] = file.boards;
      expect(exported?.levels.priority?.map(({ name }) => name)).toContain("High");
      expect(exported?.levels.complexity).toBeNull();
      expect(exported?.columns.map(({ name, cards }) => [name, cards.length])).toEqual([
        ["To do", 1],
        ["In progress", 1],
        ["Done", 0],
      ]);
      expect(exported?.columns[0]?.cards[0]).toMatchObject({
        number: 2,
        title: "Build",
        description: "Do it",
        prerequisites: [1],
        unlockCondition: { type: "any", conditions: [{ type: "cardDone", card: "#1" }] },
        priority: "High",
        complexity: null,
        tags: ["ui"],
        createdBy: ADA,
        updatedBy: { name: "Robot", kind: "agent" },
      });
      expect(exported?.history.map(({ change }) => change.kind)).toEqual([
        "cardAdded",
        "cardAdded",
        "boardLevelsChanged",
        "cardEdited",
        "cardMoved",
      ]);
      expect(exported?.history[3]).toMatchObject({
        by: { name: "Robot", kind: "agent" },
        change: {
          card: { number: 2, title: "Build" },
          edits: {
            prerequisites: { added: [{ number: 1, title: "Plan" }], removed: [] },
            unlockCondition: {
              from: null,
              to: { type: "any", conditions: [{ type: "cardDone", card: "#1" }] },
            },
          },
        },
      });
    });
  });

  it("leaves out account data, tokens and database ids", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const [card = ""] = await seedCards(client, boardId, columnIds[0], ["Plan"]);
      const { secret, agentId } = await addAgent(client, workspaceId, "admin");

      const { body } = await client.get(`/workspaces/${workspaceId}/export`);

      const text = JSON.stringify(body);
      const secrets = [client.email, client.userId, secret, secret.slice(0, 8), agentId];
      for (const hidden of [...secrets, workspaceId, boardId, card, ...columnIds]) {
        expect(text).not.toContain(hidden);
      }
    });
  });

  it("names deleted cards in the history's rules, or keeps the id of those nothing tells of", async () => {
    await withClient(async (client, { db }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const [plan = "", build = ""] = await seedCards(client, boardId, columnIds[0], [
        "Plan",
        "Build",
      ]);
      const unknown = "0192f3a0-0000-7000-8000-000000000000";
      const ruleOn = (card: string) => ({ type: "cardDone", card }) as const;
      await client.delete(`/cards/${plan}`);
      const change: BoardChange = {
        kind: "cardEdited",
        card: { id: build, number: 2, title: "Build" },
        edits: { unlockCondition: { from: ruleOn(unknown), to: ruleOn(plan) } },
      };
      await db.insert(historyEntries).values({ workspaceId, boardId, change });

      const { body } = await client.get<WorkspaceExport>(`/workspaces/${workspaceId}/export`);

      expect(body.boards[0]?.history.at(-1)).toMatchObject({
        by: null,
        change: { edits: { unlockCondition: { from: ruleOn(unknown), to: ruleOn("#1") } } },
      });
      const stored = await db
        .select({ change: historyEntries.change })
        .from(historyEntries)
        .where(eq(historyEntries.boardId, boardId))
        .orderBy(asc(historyEntries.id));
      expect(body.boards[0]?.history.map(({ change }) => change.kind)).toEqual(
        stored.map(({ change }) => change.kind),
      );
    });
  });

  it("is for owners and admins", async () => {
    await withClient(async (client, { signUp }) => {
      const { workspaceId } = await seedBoard(client);
      const [bea, cleo] = [await signUp("Bea"), await signUp("Cleo")];
      await addMember(client, workspaceId, bea, "admin");
      await addMember(client, workspaceId, cleo, "member");

      expect((await bea.get(`/workspaces/${workspaceId}/export`)).status).toBe(200);
      expect((await cleo.get(`/workspaces/${workspaceId}/export`)).status).toBe(403);
    });
  });
});
