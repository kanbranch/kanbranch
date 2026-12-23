import { deletedCards } from "@kanbranch/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import { DELETED_CARD_DAYS } from "../store/deleted-cards";
import { hasTestDatabase, type Ids, seedBoard, seedCards, useRollbackClient } from "../testing";

interface CardBody {
  readonly id: string;
  readonly number: number;
  readonly columnId: string;
  readonly title: string;
  readonly description: string;
  readonly unlockCondition: unknown;
  readonly priorityId: string | null;
  readonly tagIds: string[];
  readonly createdBy: string | null;
  readonly createdAt: string;
}

interface RestoredBody extends CardBody {
  readonly lost: unknown;
}

const NOTHING_LOST = {
  column: false,
  priority: false,
  complexity: false,
  tags: 0,
  prerequisiteIds: [],
  dependentIds: [],
};

interface BoardBody {
  readonly cards: CardBody[];
  readonly dependencies: { prerequisiteId: string; dependentId: string }[];
  readonly scales: { priority: { levels: Ids[] } };
}

async function boardOf(client: InProcessClient, boardId: string): Promise<BoardBody> {
  return (await client.get<BoardBody>(`/boards/${boardId}`)).body;
}

function cardIn(board: BoardBody, cardId: string): CardBody | undefined {
  return board.cards.find(({ id }) => id === cardId);
}

const done = (card: string) => ({ type: "cardDone", card });

describe.skipIf(!hasTestDatabase)("restoring deleted cards", () => {
  const withClient = useRollbackClient();

  it("puts a card back as it was, with its links and its place in others' rules", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const [plan = "", build = "", ship = "", after = ""] = await seedCards(
        client,
        boardId,
        columnIds[0],
        ["Plan", "Build", "Ship", "After"],
      );
      const high = (await boardOf(client, boardId)).scales.priority.levels[2]?.id;
      const tag = await client.post<Ids>(`/workspaces/${workspaceId}/tags`, { name: "ui" });
      await client.patch(`/cards/${build}`, {
        description: "Steps.",
        priorityId: high,
        tagIds: [tag.body.id],
        prerequisiteIds: [plan],
      });
      const rule = { type: "any", conditions: [done(build), done(plan)] };
      await client.patch(`/cards/${ship}`, {
        prerequisiteIds: [build, plan],
        unlockCondition: rule,
      });
      const before = cardIn(await boardOf(client, boardId), build);

      expect((await client.delete(`/cards/${build}`)).status).toBe(204);
      const stripped = await boardOf(client, boardId);
      expect(cardIn(stripped, ship)?.unlockCondition).toEqual({
        type: "any",
        conditions: [done(plan)],
      });

      const restored = await client.post<RestoredBody>(`/cards/${build}/restore`);
      expect(restored.status, JSON.stringify(restored.body)).toBe(201);
      expect(restored.body).toMatchObject({
        id: build,
        number: 2,
        columnId: columnIds[0],
        title: "Build",
        description: "Steps.",
        priorityId: high,
        tagIds: [tag.body.id],
        createdBy: client.userId,
        createdAt: before?.createdAt,
        lost: NOTHING_LOST,
      });
      const board = await boardOf(client, boardId);
      expect(board.cards.map(({ title }) => title)).toEqual(["Plan", "Build", "Ship", "After"]);
      expect(board.dependencies).toEqual(
        expect.arrayContaining([
          { prerequisiteId: plan, dependentId: build },
          { prerequisiteId: build, dependentId: ship },
        ]),
      );
      expect(cardIn(board, ship)?.unlockCondition).toEqual(rule);
      expect(cardIn(board, after)?.unlockCondition).toBeNull();

      const history = await client.get<{ items: { change: { kind: string; column?: string } }[] }>(
        `/boards/${boardId}/history?limit=1`,
      );
      expect(history.body.items[0]?.change).toMatchObject({
        kind: "cardRestored",
        column: "To do",
      });
      expect((await client.post(`/cards/${build}/restore`)).status).toBe(404);
    });
  });

  it("keeps what changed since: rules, columns, levels, tags and links that would loop", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const column = await client.post<Ids>(`/boards/${boardId}/columns`, {
        name: "Review",
        category: "active",
      });
      const [first = "", middle = "", last = ""] = await seedCards(client, boardId, columnIds[0], [
        "First",
        "Middle",
        "Last",
      ]);
      const levels = (await boardOf(client, boardId)).scales.priority.levels;
      const tag = await client.post<Ids>(`/workspaces/${workspaceId}/tags`, { name: "gone" });
      expect(
        (await client.post(`/cards/${middle}/move`, { columnId: column.body.id })).status,
      ).toBe(200);
      await client.patch(`/cards/${middle}`, {
        prerequisiteIds: [first],
        priorityId: levels[0]?.id,
        tagIds: [tag.body.id],
      });
      await client.patch(`/cards/${last}`, {
        prerequisiteIds: [middle],
        unlockCondition: { type: "all", conditions: [done(middle)] },
      });
      expect((await client.delete(`/cards/${middle}`)).status).toBe(204);

      await client.patch(`/cards/${last}`, { title: "Last one", unlockCondition: null });
      await client.put(`/cards/${first}/prerequisites/${last}`, {});
      await client.delete(`/columns/${column.body.id}`);
      await client.delete(`/levels/${levels[0]?.id}`);
      await client.delete(`/tags/${tag.body.id}`);

      const restored = await client.post<RestoredBody>(`/cards/${middle}/restore`);
      expect(restored.status, JSON.stringify(restored.body)).toBe(201);
      expect(restored.body).toMatchObject({
        columnId: columnIds[0],
        priorityId: null,
        tagIds: [],
        lost: {
          column: true,
          priority: true,
          complexity: false,
          tags: 1,
          prerequisiteIds: [],
          dependentIds: [last],
        },
      });
      const board = await boardOf(client, boardId);
      // New to the column it goes to, it shows first there.
      expect(board.cards.map(({ title }) => title)).toEqual(["Middle", "First", "Last one"]);
      expect(board.dependencies).toContainEqual({ prerequisiteId: first, dependentId: middle });
      expect(board.dependencies).not.toContainEqual({ prerequisiteId: middle, dependentId: last });
      expect(cardIn(board, last)?.unlockCondition).toBeNull();
    });
  });

  it("refuses cards that are not deleted, or deleted elsewhere", async () => {
    await withClient(async (client, { signUp }) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [card = ""] = await seedCards(client, boardId, columnIds[0], ["Mine"]);
      expect((await client.post(`/cards/${card}/restore`)).status).toBe(404);
      await client.delete(`/cards/${card}`);

      const outsider = await signUp("Outsider");
      expect((await outsider.post(`/cards/${card}/restore`)).status).toBe(404);
      expect((await client.post(`/cards/${card}/restore`)).status).toBe(201);
    });
  });

  it("finds deleted cards by number until they are restored, for members only", async () => {
    await withClient(async (client, { signUp }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const [card = ""] = await seedCards(client, boardId, columnIds[0], ["Mine"]);
      const path = `/workspaces/${workspaceId}/deleted-cards/1`;
      expect((await client.get(path)).status).toBe(404);

      await client.delete(`/cards/${card}`);
      expect((await client.get(path)).body).toMatchObject({
        id: card,
        number: 1,
        boardId,
        title: "Mine",
      });
      const outsider = await signUp("Outsider");
      expect((await outsider.get(path)).status).toBe(404);

      await client.post(`/cards/${card}/restore`);
      expect((await client.get(path)).status).toBe(404);
    });
  });

  it(`forgets cards deleted more than ${DELETED_CARD_DAYS} days ago`, async () => {
    await withClient(async (client, { db }) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [old = "", recent = "", next = ""] = await seedCards(client, boardId, columnIds[0], [
        "Old",
        "Recent",
        "Next",
      ]);
      await client.delete(`/cards/${old}`);
      await client.delete(`/cards/${recent}`);
      const longAgo = new Date(Date.now() - (DELETED_CARD_DAYS + 1) * 24 * 60 * 60 * 1000);
      await db.update(deletedCards).set({ deletedAt: longAgo }).where(eq(deletedCards.cardId, old));
      await client.delete(`/cards/${next}`);

      expect((await client.post(`/cards/${old}/restore`)).status).toBe(404);
      expect((await client.post(`/cards/${recent}/restore`)).status).toBe(201);
    });
  });
});
