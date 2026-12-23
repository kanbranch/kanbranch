import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import {
  addMember,
  hasTestDatabase,
  type Ids,
  seedBoard,
  seedCards,
  useRollbackClient,
} from "../testing";

interface ScaleBody {
  readonly id: string;
  readonly kind: "priority" | "complexity";
  readonly boardId: string | null;
  readonly levels: { id: string; name: string; color: string }[];
}

/** The workspace's scales by kind, as its list answers them. */
async function workspaceScales(
  client: InProcessClient,
  workspaceId: string,
): Promise<Record<ScaleBody["kind"], ScaleBody>> {
  const response = await client.get<{ items: ScaleBody[] }>(`/workspaces/${workspaceId}/scales`);
  const [priority, complexity] = response.body.items;
  if (priority === undefined || complexity === undefined) {
    throw new Error(`Expected two scales, got ${JSON.stringify(response.body)}.`);
  }
  return { priority, complexity };
}

/** The level of `scale` named `name`. */
function levelId(scale: ScaleBody, name: string): string {
  const level = scale.levels.find((candidate) => candidate.name === name);
  if (level === undefined) {
    throw new Error(`No level ${name} in ${JSON.stringify(scale.levels)}.`);
  }
  return level.id;
}

const names = (scale: ScaleBody) => scale.levels.map((level) => level.name);
const colors = (scale: ScaleBody) => scale.levels.map((level) => level.color);

describe.skipIf(!hasTestDatabase)("level routes", () => {
  const withClient = useRollbackClient();

  it("lists a workspace's scales, the ones its boards use", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId } = await seedBoard(client);
      const scales = await workspaceScales(client, workspaceId);

      expect(scales.priority).toMatchObject({ kind: "priority", boardId: null });
      expect(names(scales.priority)).toEqual(["Low", "Medium", "High", "Urgent"]);
      expect(colors(scales.priority)).toEqual(["gray", "yellow", "orange", "red"]);
      expect(names(scales.complexity)).toEqual(["XS", "S", "M", "L", "XL"]);
      const board = await client.get<{ scales: Record<string, ScaleBody> }>(`/boards/${boardId}`);
      expect(board.body.scales.priority?.id).toBe(scales.priority.id);
    });
  });

  it("adds, renames and moves levels, which the workspace's boards show", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId } = await seedBoard(client);
      const { priority } = await workspaceScales(client, workspaceId);

      const added = await client.post<Ids>(`/scales/${priority.id}/levels`, {
        name: " Blocker ",
        beforeId: levelId(priority, "High"),
      });
      expect(added).toMatchObject({ status: 201, body: { name: "Blocker" } });
      await client.post(`/scales/${priority.id}/levels`, { name: "Someday" });
      const renamed = await client.patch(`/levels/${levelId(priority, "Low")}`, { name: "Minor" });
      expect(renamed).toMatchObject({ status: 200, body: { name: "Minor" } });
      const moved = await client.post(`/levels/${added.body.id}/move`, {});
      expect(moved.status).toBe(200);

      const board = await client.get<{ scales: Record<string, ScaleBody> }>(`/boards/${boardId}`);
      const shown = board.body.scales.priority;
      expect(shown && names(shown)).toEqual([
        "Minor",
        "Medium",
        "High",
        "Urgent",
        "Someday",
        "Blocker",
      ]);
    });
  });

  it("colors levels, gray unless told otherwise", async () => {
    await withClient(async (client) => {
      const { workspaceId } = await seedBoard(client);
      const { priority } = await workspaceScales(client, workspaceId);

      const plain = await client.post(`/scales/${priority.id}/levels`, { name: "Someday" });
      expect(plain).toMatchObject({ status: 201, body: { color: "gray" } });
      const added = await client.post<Ids>(`/scales/${priority.id}/levels`, {
        name: "Blocker",
        color: "purple",
      });
      expect(added).toMatchObject({ status: 201, body: { color: "purple" } });
      const low = levelId(priority, "Low");
      const recolored = await client.patch(`/levels/${low}`, { color: "blue" });
      expect(recolored).toMatchObject({ status: 200, body: { name: "Low", color: "blue" } });
      const both = await client.patch(`/levels/${low}`, { name: "Minor", color: "green" });
      expect(both).toMatchObject({ status: 200, body: { name: "Minor", color: "green" } });

      const unknown = await client.patch(`/levels/${low}`, { color: "magenta" });
      expect(unknown).toMatchObject({ status: 400, body: { issues: [{ path: "color" }] } });
      const empty = await client.patch(`/levels/${low}`, {});
      expect(empty.status).toBe(400);
    });
  });

  it("refuses a name another level of the scale has, whatever its case", async () => {
    await withClient(async (client) => {
      const { workspaceId } = await seedBoard(client);
      const { priority, complexity } = await workspaceScales(client, workspaceId);

      const added = await client.post(`/scales/${priority.id}/levels`, { name: "urgent" });
      expect(added).toMatchObject({
        status: 400,
        body: {
          issues: [{ path: "name", message: "Another level of this scale is named urgent." }],
        },
      });
      const renamed = await client.patch(`/levels/${levelId(priority, "Low")}`, { name: "HIGH" });
      expect(renamed).toMatchObject({ status: 400, body: { issues: [{ path: "name" }] } });

      // Each scale has its own names, and a level may keep its own in another case.
      const elsewhere = await client.post(`/scales/${complexity.id}/levels`, { name: "Urgent" });
      expect(elsewhere.status).toBe(201);
      const recased = await client.patch(`/levels/${levelId(priority, "Low")}`, { name: "low" });
      expect(recased.status).toBe(200);
    });
  });

  it("refuses to place a level before one of another scale", async () => {
    await withClient(async (client) => {
      const { workspaceId } = await seedBoard(client);
      const { priority, complexity } = await workspaceScales(client, workspaceId);

      const added = await client.post(`/scales/${priority.id}/levels`, {
        name: "Blocker",
        beforeId: levelId(complexity, "M"),
      });
      expect(added).toMatchObject({ status: 400, body: { issues: [{ path: "beforeId" }] } });
      const moved = await client.post(`/levels/${levelId(priority, "Low")}/move`, {
        beforeId: levelId(complexity, "M"),
      });
      expect(moved).toMatchObject({ status: 400, body: { issues: [{ path: "beforeId" }] } });
    });
  });

  it("deletes a level, moving its cards to another or to none", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const { priority } = await workspaceScales(client, workspaceId);
      const [urgent = "", high = ""] = await seedCards(client, boardId, columnIds[0], [
        "Urgent one",
        "High one",
      ]);
      await client.patch(`/cards/${urgent}`, { priorityId: levelId(priority, "Urgent") });
      await client.patch(`/cards/${high}`, { priorityId: levelId(priority, "High") });

      const moved = await client.delete(
        `/levels/${levelId(priority, "Urgent")}?moveCardsTo=${levelId(priority, "High")}`,
      );
      expect(moved.status).toBe(204);
      const cleared = await client.delete(`/levels/${levelId(priority, "High")}`);
      expect(cleared.status).toBe(204);

      const after = await workspaceScales(client, workspaceId);
      expect(names(after.priority)).toEqual(["Low", "Medium"]);
      for (const cardId of [urgent, high]) {
        expect((await client.get(`/cards/${cardId}`)).body).toMatchObject({ priorityId: null });
      }
    });
  });

  it("moves a deleted level's cards only to another level of its scale", async () => {
    await withClient(async (client) => {
      const { workspaceId } = await seedBoard(client);
      const { priority, complexity } = await workspaceScales(client, workspaceId);
      const low = levelId(priority, "Low");

      for (const moveCardsTo of [low, levelId(complexity, "XS")]) {
        const response = await client.delete(`/levels/${low}?moveCardsTo=${moveCardsTo}`);
        expect(response).toMatchObject({
          status: 400,
          body: { detail: "Invalid request query.", issues: [{ path: "moveCardsTo" }] },
        });
      }
      expect(names((await workspaceScales(client, workspaceId)).priority)).toContain("Low");
    });
  });

  it("lets members see the levels, but only owners and admins change them", async () => {
    await withClient(async (ada, { signUp }) => {
      const { workspaceId } = await seedBoard(ada);
      const { priority } = await workspaceScales(ada, workspaceId);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "member");
      const low = levelId(priority, "Low");

      expect((await bob.get(`/workspaces/${workspaceId}/scales`)).status).toBe(200);
      const refusals = [
        await bob.post(`/scales/${priority.id}/levels`, { name: "Blocker" }),
        await bob.patch(`/levels/${low}`, { name: "Minor" }),
        await bob.post(`/levels/${low}/move`, {}),
        await bob.delete(`/levels/${low}`),
      ];
      expect(refusals.map((response) => response.status)).toEqual([403, 403, 403, 403]);
      expect(names((await workspaceScales(ada, workspaceId)).priority)).toEqual([
        "Low",
        "Medium",
        "High",
        "Urgent",
      ]);
    });
  });

  it("gives a board levels of its own, which change apart from the workspace's", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const other = await client.post<Ids>(`/workspaces/${workspaceId}/boards`, { name: "Other" });
      const shared = await workspaceScales(client, workspaceId);
      const [cardId = ""] = await seedCards(client, boardId, columnIds[0], ["Rated"]);
      await client.patch(`/cards/${cardId}`, { priorityId: levelId(shared.priority, "High") });

      const own = await client.put<ScaleBody>(`/boards/${boardId}/scales/priority`);
      expect(own).toMatchObject({ status: 201, body: { kind: "priority", boardId } });
      expect(names(own.body)).toEqual(names(shared.priority));
      expect(colors(own.body)).toEqual(colors(shared.priority));
      expect((await client.get(`/cards/${cardId}`)).body).toMatchObject({
        priorityId: levelId(own.body, "High"),
      });

      await client.patch(`/levels/${levelId(own.body, "High")}`, { name: "Important" });
      expect(names((await workspaceScales(client, workspaceId)).priority)).toContain("High");
      const otherBoard = await client.get<{ scales: Record<string, ScaleBody> }>(
        `/boards/${other.body.id}`,
      );
      expect(otherBoard.body.scales.priority?.id).toBe(shared.priority.id);
      // A workspace level no longer rates this board's cards.
      const refused = await client.patch(`/cards/${cardId}`, {
        priorityId: levelId(shared.priority, "Low"),
      });
      expect(refused.status).toBe(400);

      const again = await client.put<ScaleBody>(`/boards/${boardId}/scales/priority`);
      expect(again).toMatchObject({ status: 200, body: { id: own.body.id } });
    });
  });

  it("puts a board back on its workspace's levels, keeping the cards' levels by name", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const shared = await workspaceScales(client, workspaceId);
      const own = (await client.put<ScaleBody>(`/boards/${boardId}/scales/priority`)).body;
      await client.patch(`/levels/${levelId(own, "Low")}`, { name: "LOW" });
      await client.patch(`/levels/${levelId(own, "High")}`, { name: "Important" });
      const [low = "", important = ""] = await seedCards(client, boardId, columnIds[0], [
        "Low one",
        "Important one",
      ]);
      await client.patch(`/cards/${low}`, { priorityId: levelId(own, "Low") });
      await client.patch(`/cards/${important}`, { priorityId: levelId(own, "High") });

      const back = await client.delete(`/boards/${boardId}/scales/priority`);
      expect(back.status).toBe(204);
      expect((await client.get(`/cards/${low}`)).body).toMatchObject({
        priorityId: levelId(shared.priority, "Low"),
      });
      expect((await client.get(`/cards/${important}`)).body).toMatchObject({ priorityId: null });
      const board = await client.get<{ scales: Record<string, ScaleBody> }>(`/boards/${boardId}`);
      expect(board.body.scales.priority?.id).toBe(shared.priority.id);

      const again = await client.delete(`/boards/${boardId}/scales/priority`);
      expect(again).toMatchObject({
        status: 404,
        body: { detail: `Board ${boardId} has no priority levels of its own.` },
      });
    });
  });

  it("deletes a board with levels of its own, and cards rated with them", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const own = (await client.put<ScaleBody>(`/boards/${boardId}/scales/complexity`)).body;
      const [cardId = ""] = await seedCards(client, boardId, columnIds[0], ["Rated"]);
      await client.patch(`/cards/${cardId}`, { complexityId: levelId(own, "M") });

      expect((await client.delete(`/boards/${boardId}`)).status).toBe(204);
    });
  });

  it("lets only owners and admins give a board levels of its own, or take them back", async () => {
    await withClient(async (ada, { signUp }) => {
      const { workspaceId, boardId } = await seedBoard(ada);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "member");

      expect((await bob.put(`/boards/${boardId}/scales/priority`)).status).toBe(403);
      await ada.put(`/boards/${boardId}/scales/priority`);
      expect((await bob.delete(`/boards/${boardId}/scales/priority`)).status).toBe(403);
    });
  });

  it("restores a level of a board's own with the cards nobody rated again since", async () => {
    await withClient(async (client, { signUp }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const own = (await client.put<ScaleBody>(`/boards/${boardId}/scales/priority`)).body;
      const [high, low, urgent] = ["High", "Low", "Urgent"].map((name) => levelId(own, name));
      const [kept = "", rerated = ""] = await seedCards(client, boardId, columnIds[0], [
        "Kept",
        "Rated again",
      ]);
      await client.patch(`/cards/${kept}`, { priorityId: high });
      await client.patch(`/cards/${rerated}`, { priorityId: high });
      await client.delete(`/levels/${high}?moveCardsTo=${low}`);
      await client.patch(`/cards/${rerated}`, { priorityId: urgent });
      const bob = await signUp("Bob");
      expect((await bob.post(`/levels/${high}/restore`)).status).toBe(404);
      await addMember(client, workspaceId, bob, "member");
      expect((await bob.post(`/levels/${high}/restore`)).status).toBe(403);

      const taken = await client.post<Ids>(`/scales/${own.id}/levels`, { name: "HIGH" });
      expect(await client.post(`/levels/${high}/restore`)).toMatchObject({
        status: 409,
        body: { detail: "Another level of this scale is named High." },
      });
      await client.delete(`/levels/${taken.body.id}`);

      const restored = await client.post(`/levels/${high}/restore`);
      expect(restored).toMatchObject({ status: 201, body: { id: high, name: "High" } });
      const board = await client.get<{ scales: { priority: ScaleBody } }>(`/boards/${boardId}`);
      expect(names(board.body.scales.priority)).toEqual(["Low", "Medium", "High", "Urgent"]);
      expect((await client.get(`/cards/${kept}`)).body).toMatchObject({ priorityId: high });
      expect((await client.get(`/cards/${rerated}`)).body).toMatchObject({ priorityId: urgent });
      expect((await client.post(`/levels/${high}/restore`)).status).toBe(404);
    });
  });

  it("keeps no deleted level of a workspace", async () => {
    await withClient(async (client) => {
      const { workspaceId } = await seedBoard(client);
      const { priority } = await workspaceScales(client, workspaceId);
      await client.delete(`/levels/${levelId(priority, "High")}`);

      const restored = await client.post(`/levels/${levelId(priority, "High")}/restore`);
      expect(restored.status).toBe(404);
    });
  });

  it("gives a board back the levels it gave up, with its cards' ratings", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const shared = await workspaceScales(client, workspaceId);
      const own = (await client.put<ScaleBody>(`/boards/${boardId}/scales/priority`)).body;
      await client.patch(`/levels/${levelId(own, "High")}`, { name: "Important", color: "pink" });
      const [lost = "", rerated = ""] = await seedCards(client, boardId, columnIds[0], [
        "Lost its level",
        "Rated again",
      ]);
      await client.patch(`/cards/${lost}`, { priorityId: levelId(own, "High") });
      await client.patch(`/cards/${rerated}`, { priorityId: levelId(own, "Low") });
      await client.delete(`/boards/${boardId}/scales/priority`);
      await client.patch(`/cards/${rerated}`, { priorityId: levelId(shared.priority, "Medium") });

      const restored = await client.post<ScaleBody>(`/scales/${own.id}/restore`);
      expect(restored).toMatchObject({ status: 201, body: { id: own.id, boardId } });
      expect(names(restored.body)).toEqual(["Low", "Medium", "Important", "Urgent"]);
      expect(colors(restored.body)).toEqual(["gray", "yellow", "pink", "red"]);
      expect((await client.get(`/cards/${lost}`)).body).toMatchObject({
        priorityId: levelId(own, "High"),
      });
      expect((await client.get(`/cards/${rerated}`)).body).toMatchObject({
        priorityId: levelId(own, "Medium"),
      });

      await client.delete(`/boards/${boardId}/scales/priority`);
      await client.put(`/boards/${boardId}/scales/priority`);
      expect((await client.post(`/scales/${own.id}/restore`)).status).toBe(409);
    });
  });
});
