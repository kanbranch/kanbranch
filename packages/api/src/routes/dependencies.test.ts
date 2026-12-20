import type { UnlockCondition } from "@kanbranch/core";
import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import {
  hasTestDatabase,
  type SeededBoard,
  seedBoard,
  seedCards,
  useRollbackClient,
} from "../testing";

interface CardState {
  id: string;
  locked: boolean;
  unlockCondition: UnlockCondition | null;
}

interface BoardState {
  cards: CardState[];
  dependencies: { prerequisiteId: string; dependentId: string }[];
}

async function boardState(client: InProcessClient, boardId: string): Promise<BoardState> {
  return (await client.get<BoardState>(`/boards/${boardId}`)).body;
}

async function lockedIds(client: InProcessClient, boardId: string): Promise<string[]> {
  const { cards } = await boardState(client, boardId);
  return cards.filter((card) => card.locked).map((card) => card.id);
}

function requirePath(cardId: string, prerequisiteId: string): string {
  return `/cards/${cardId}/prerequisites/${prerequisiteId}`;
}

function done(card: string): UnlockCondition {
  return { type: "cardDone", card };
}

/** A board with cards a, b, c in "To do", and c requiring both a and b. */
async function seedTree(
  client: InProcessClient,
): Promise<SeededBoard & Record<"a" | "b" | "c", string>> {
  const board = await seedBoard(client);
  const [a, b, c] = await seedCards(client, board.boardId, board.columnIds[0], ["A", "B", "C"]);
  if (a === undefined || b === undefined || c === undefined) {
    throw new Error("Expected three cards.");
  }
  await client.put(requirePath(c, a));
  await client.put(requirePath(c, b));
  return { ...board, a, b, c };
}

describe.skipIf(!hasTestDatabase)("dependency, rule and lock routes", () => {
  const withClient = useRollbackClient();

  it("adds a prerequisite once and reports it on the board", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [a, c] = await seedCards(client, boardId, columnIds[0], ["A", "C"]);
      if (a === undefined || c === undefined) throw new Error("Expected two cards.");

      const added = await client.put(requirePath(c, a));
      expect(added).toEqual({ status: 201, body: { prerequisiteId: a, dependentId: c } });
      expect((await client.put(requirePath(c, a))).status).toBe(200);

      const { dependencies } = await boardState(client, boardId);
      expect(dependencies).toEqual([{ prerequisiteId: a, dependentId: c }]);
    });
  });

  it("locks a card until every prerequisite is done, by default", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds, a, b, c } = await seedTree(client);
      const doneColumn = columnIds[2];
      expect(await lockedIds(client, boardId)).toEqual([c]);

      await client.post(`/cards/${a}/move`, { columnId: doneColumn });
      expect(await lockedIds(client, boardId)).toEqual([c]);

      await client.post(`/cards/${b}/move`, { columnId: doneColumn });
      expect(await lockedIds(client, boardId)).toEqual([]);
      expect((await client.get<CardState>(`/cards/${c}`)).body.locked).toBe(false);
    });
  });

  it("refuses a dependency that would close a cycle and names the cycle", async () => {
    await withClient(async (client) => {
      const { a, c } = await seedTree(client);

      const cycle = await client.put(requirePath(a, c));
      expect(cycle.status).toBe(409);
      expect(cycle.body).toMatchObject({ type: "/problems/dependency-cycle", cycle: [c, a, c] });

      const self = await client.put(requirePath(a, a));
      expect(self.status).toBe(409);
      expect(self.body).toMatchObject({ cycle: [a, a] });
    });
  });

  it("blocks moving a locked card forward, but lets it move within its category or back", async () => {
    await withClient(async (client) => {
      const { columnIds, a, b, c } = await seedTree(client);
      const [todo, doing, done] = columnIds;

      const blocked = await client.post(`/cards/${c}/move`, { columnId: doing });
      expect(blocked).toMatchObject({
        status: 409,
        body: { type: "/problems/card-locked", title: "Card locked", status: 409 },
      });
      expect((await client.post(`/cards/${c}/move`, { columnId: todo, beforeId: a })).status).toBe(
        200,
      );

      await client.post(`/cards/${a}/move`, { columnId: done });
      await client.post(`/cards/${b}/move`, { columnId: done });
      expect((await client.post(`/cards/${c}/move`, { columnId: doing })).status).toBe(200);

      await client.post(`/cards/${a}/move`, { columnId: todo });
      expect((await client.post(`/cards/${c}/move`, { columnId: done })).status).toBe(409);
      const back = await client.post(`/cards/${c}/move`, { columnId: todo });
      expect(back).toMatchObject({ status: 200, body: { locked: true, warnings: [] } });
    });
  });

  it("moves a locked card forward with a warning on a board that only warns", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds, a, c } = await seedTree(client);
      await client.patch(`/boards/${boardId}`, { lockPolicy: "warn" });

      const warned = await client.post(`/cards/${c}/move`, { columnId: columnIds[1] });
      expect(warned).toMatchObject({
        status: 200,
        body: {
          columnId: columnIds[1],
          locked: true,
          warnings: [{ code: "movedWhileLocked" }],
        },
      });

      const unlocked = await client.post(`/cards/${a}/move`, { columnId: columnIds[1] });
      expect(unlocked).toMatchObject({ status: 200, body: { locked: false, warnings: [] } });
    });
  });

  it("blocks a column change that leaves its cards locked, judged as the change leaves them", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds, b, c } = await seedTree(client);
      const [todo, doing] = columnIds;

      const active = await client.patch(`/columns/${todo}`, { category: "active" });
      expect(active).toMatchObject({
        status: 409,
        body: { type: "/problems/card-locked", lockedCards: [c] },
      });

      // c waits on a and b: once b sits elsewhere, making To do a done column can't unlock c.
      await client.post(`/cards/${b}/move`, { columnId: doing });
      const withB = await client.patch(`/columns/${todo}`, { category: "done" });
      expect(withB).toMatchObject({ status: 409, body: { lockedCards: [c] } });
      const board = await client.get<{ columns: { category: string }[] }>(`/boards/${boardId}`);
      expect(board.body.columns.map((column) => column.category)).toEqual([
        "not_started",
        "active",
        "done",
      ]);

      // With a and b beside it, c's rule is met as the column becomes done.
      await client.post(`/cards/${b}/move`, { columnId: todo });
      const together = await client.patch(`/columns/${todo}`, {
        name: "Shipped",
        category: "done",
      });
      expect(together).toMatchObject({
        status: 200,
        body: { name: "Shipped", category: "done", warnings: [] },
      });
      expect(await lockedIds(client, boardId)).toEqual([]);
    });
  });

  it("lets a column holding locked cards be renamed or move back", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds, c } = await seedTree(client);
      const done = columnIds[2];
      await client.patch(`/boards/${boardId}`, { lockPolicy: "warn" });
      await client.post(`/cards/${c}/move`, { columnId: done });
      await client.patch(`/boards/${boardId}`, { lockPolicy: "block" });

      const renamed = await client.patch(`/columns/${done}`, { name: "Shipped" });
      expect(renamed).toMatchObject({ status: 200, body: { warnings: [] } });
      const back = await client.patch(`/columns/${done}`, { category: "active" });
      expect(back).toMatchObject({ status: 200, body: { category: "active", warnings: [] } });
      expect((await client.patch(`/columns/${done}`, { category: "done" })).status).toBe(409);
    });
  });

  it("changes a column holding locked cards with a warning on a board that only warns", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds, c } = await seedTree(client);
      await client.patch(`/boards/${boardId}`, { lockPolicy: "warn" });

      const warned = await client.patch(`/columns/${columnIds[0]}`, { category: "active" });
      expect(warned).toMatchObject({
        status: 200,
        body: {
          category: "active",
          warnings: [{ code: "movedWhileLocked", message: expect.stringContaining(c) }],
        },
      });
    });
  });

  it("refuses a prerequisite from another board", async () => {
    await withClient(async (client) => {
      const home = await seedBoard(client, "Home");
      const away = await seedBoard(client, "Away");
      const [mine] = await seedCards(client, home.boardId, home.columnIds[0], ["Mine"]);
      const [theirs] = await seedCards(client, away.boardId, away.columnIds[0], ["Theirs"]);

      const response = await client.put(requirePath(mine ?? "", theirs ?? ""));
      expect(response).toMatchObject({
        status: 400,
        body: { detail: "Invalid request path.", issues: [{ path: "prerequisiteId" }] },
      });
    });
  });

  it("follows a custom rule instead of the default", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds, a, b, c } = await seedTree(client);
      const either: UnlockCondition = { type: "any", conditions: [done(a), done(b)] };

      const updated = await client.patch(`/cards/${c}`, { unlockCondition: either });
      expect(updated).toMatchObject({
        status: 200,
        body: { unlockCondition: either, locked: true },
      });

      await client.post(`/cards/${a}/move`, { columnId: columnIds[2] });
      expect(await lockedIds(client, boardId)).toEqual([]);

      const reset = await client.patch(`/cards/${c}`, { unlockCondition: null });
      expect(reset).toMatchObject({ status: 200, body: { unlockCondition: null, locked: true } });
    });
  });

  it("rejects rules that use non-prerequisites or are malformed", async () => {
    await withClient(async (client) => {
      const { a, c } = await seedTree(client);

      const outsider = await client.patch(`/cards/${a}`, { unlockCondition: done(c) });
      expect(outsider.status).toBe(400);
      expect(outsider.body).toMatchObject({ issues: [{ path: "unlockCondition" }] });

      const malformed = await client.patch(`/cards/${c}`, {
        unlockCondition: { type: "any", conditions: [{ type: "cardDone", card: "" }] },
      });
      expect(malformed.status).toBe(400);
      expect(malformed.body).toMatchObject({
        issues: [{ path: "unlockCondition.conditions.0.card" }],
      });
    });
  });

  it("removes a prerequisite from the card's rule when the dependency is deleted", async () => {
    await withClient(async (client) => {
      const { boardId, a, b, c } = await seedTree(client);
      await client.patch(`/cards/${c}`, {
        unlockCondition: { type: "any", conditions: [done(a), done(b)] },
      });

      expect((await client.delete(requirePath(c, a))).status).toBe(204);
      expect((await client.delete(requirePath(c, a))).status).toBe(404);

      const { cards, dependencies } = await boardState(client, boardId);
      expect(dependencies).toEqual([{ prerequisiteId: b, dependentId: c }]);
      expect(cards.find((card) => card.id === c)?.unlockCondition).toEqual({
        type: "any",
        conditions: [done(b)],
      });
    });
  });

  it("replaces a card's prerequisites in its edit, whose rule may name the new ones", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds, a, c } = await seedTree(client);
      const [d = ""] = await seedCards(client, boardId, columnIds[0], ["D"]);
      const either: UnlockCondition = { type: "any", conditions: [done(a), done(d)] };

      const updated = await client.patch(`/cards/${c}`, {
        title: "C, again",
        prerequisiteIds: [a, d],
        unlockCondition: either,
      });
      expect(updated).toMatchObject({
        status: 200,
        body: { title: "C, again", unlockCondition: either },
      });
      const { dependencies } = await boardState(client, boardId);
      expect(dependencies).toHaveLength(2);
      expect(dependencies).toEqual(
        expect.arrayContaining([
          { prerequisiteId: a, dependentId: c },
          { prerequisiteId: d, dependentId: c },
        ]),
      );
    });
  });

  it("takes the prerequisites a card's edit removes out of its rule", async () => {
    await withClient(async (client) => {
      const { boardId, a, b, c } = await seedTree(client);
      await client.patch(`/cards/${c}`, {
        unlockCondition: { type: "any", conditions: [done(a), done(b)] },
      });

      const updated = await client.patch(`/cards/${c}`, { prerequisiteIds: [b] });
      expect(updated).toMatchObject({
        status: 200,
        body: { unlockCondition: { type: "any", conditions: [done(b)] } },
      });
      const { dependencies } = await boardState(client, boardId);
      expect(dependencies).toEqual([{ prerequisiteId: b, dependentId: c }]);
    });
  });

  it("refuses prerequisites in a card's edit that close a cycle or are elsewhere, saving none of it", async () => {
    await withClient(async (client) => {
      const { boardId, a, b, c } = await seedTree(client);
      const away = await seedBoard(client, "Away");
      const [theirs = ""] = await seedCards(client, away.boardId, away.columnIds[0], ["Theirs"]);
      const before = await boardState(client, boardId);

      const cycle = await client.patch(`/cards/${a}`, { title: "Loop", prerequisiteIds: [c] });
      expect(cycle).toMatchObject({ status: 409, body: { type: "/problems/dependency-cycle" } });
      expect((cycle.body as { cycle: string[] }).cycle).toEqual(expect.arrayContaining([a, c]));
      const elsewhere = await client.patch(`/cards/${c}`, { prerequisiteIds: [a, theirs] });
      expect(elsewhere).toMatchObject({
        status: 400,
        body: { issues: [{ path: "prerequisiteIds" }] },
      });
      const twice = await client.patch(`/cards/${c}`, { prerequisiteIds: [a, a] });
      expect(twice.status).toBe(400);
      const ruleOnRemoved = await client.patch(`/cards/${c}`, {
        prerequisiteIds: [a],
        unlockCondition: done(b),
      });
      expect(ruleOnRemoved).toMatchObject({
        status: 400,
        body: { issues: [{ path: "unlockCondition" }] },
      });

      expect(await boardState(client, boardId)).toEqual(before);
    });
  });

  it("removes a deleted card from its dependents' rules", async () => {
    await withClient(async (client) => {
      const { boardId, a, b, c } = await seedTree(client);
      await client.patch(`/cards/${c}`, {
        unlockCondition: { type: "atLeast", count: 2, conditions: [done(a), done(b)] },
      });

      expect((await client.delete(`/cards/${a}`)).status).toBe(204);

      const { cards, dependencies } = await boardState(client, boardId);
      expect(dependencies).toEqual([{ prerequisiteId: b, dependentId: c }]);
      expect(cards.find((card) => card.id === c)?.unlockCondition).toEqual({
        type: "atLeast",
        count: 1,
        conditions: [done(b)],
      });
    });
  });
});
