import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import { addMember, hasTestDatabase, seedBoard, seedCards, useRollbackClient } from "../testing";
import { MAX_SAVED_TREES } from "./saved-trees";

interface SavedTreeBody {
  readonly id: string;
  readonly name: string;
  readonly spots: Record<string, { x: number; y: number }>;
  readonly groups: unknown[];
}

const GROUP = { id: "g1", name: "Backend", x: 0, y: 0, width: 320, height: 160, colors: ["red"] };

const pathOf = (boardId: string) => `/boards/${boardId}/saved-trees`;

async function namesOf(client: InProcessClient, boardId: string): Promise<string[]> {
  const { body } = await client.get<{ items: SavedTreeBody[] }>(pathOf(boardId));
  return body.items.map(({ name }) => name);
}

describe.skipIf(!hasTestDatabase)("saved tree routes", () => {
  const withClient = useRollbackClient();

  it("saves, changes, lists by name and deletes arrangements", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [cardId = ""] = await seedCards(client, boardId, columnIds[0], ["Build"]);
      const contents = { spots: { [cardId]: { x: 20, y: 40 } }, groups: [GROUP] };

      const saved = await client.post<SavedTreeBody>(pathOf(boardId), {
        name: "Release",
        ...contents,
      });
      expect(saved.status).toBe(201);
      expect(saved.body).toMatchObject({ name: "Release", ...contents });
      await client.post(pathOf(boardId), { name: "by team", spots: {}, groups: [] });
      expect(await namesOf(client, boardId)).toEqual(["by team", "Release"]);

      const path = `/saved-trees/${saved.body.id}`;
      const changed = await client.patch<SavedTreeBody>(path, { name: "A release", groups: [] });
      expect(changed.status).toBe(200);
      expect(changed.body).toMatchObject({
        name: "A release",
        spots: contents.spots,
        groups: [],
      });

      expect((await client.delete(path)).status).toBe(204);
      expect((await client.delete(path)).status).toBe(404);
      expect(await namesOf(client, boardId)).toEqual(["by team"]);
    });
  });

  it("refuses a name another has, whatever its case, and groups sharing an id", async () => {
    await withClient(async (client) => {
      const { boardId } = await seedBoard(client);
      const release = { name: "Release", spots: {}, groups: [] };
      const { body } = await client.post<SavedTreeBody>(pathOf(boardId), release);
      const other = await client.post<SavedTreeBody>(pathOf(boardId), { ...release, name: "Team" });

      expect((await client.post(pathOf(boardId), { ...release, name: "release" })).status).toBe(
        400,
      );
      expect(
        (await client.patch(`/saved-trees/${other.body.id}`, { name: "RELEASE" })).status,
      ).toBe(400);
      expect((await client.patch(`/saved-trees/${body.id}`, { name: "RELEASE" })).status).toBe(200);
      expect(
        (await client.patch(`/saved-trees/${body.id}`, { groups: [GROUP, GROUP] })).status,
      ).toBe(400);
    });
  });

  it("keeps each person's to themselves, on a board they share", async () => {
    await withClient(async (ada, { signUp }) => {
      const { workspaceId, boardId } = await seedBoard(ada);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "member");
      const mine = { name: "Mine", spots: {}, groups: [] };
      const { body } = await ada.post<SavedTreeBody>(pathOf(boardId), mine);

      expect(await namesOf(bob, boardId)).toEqual([]);
      expect((await bob.patch(`/saved-trees/${body.id}`, { name: "Taken" })).status).toBe(404);
      expect((await bob.delete(`/saved-trees/${body.id}`)).status).toBe(404);
      expect((await bob.post(pathOf(boardId), mine)).status).toBe(201);
      expect(await namesOf(ada, boardId)).toEqual(["Mine"]);
    });
  });

  it("keeps so many per board", async () => {
    await withClient(async (client) => {
      const { boardId } = await seedBoard(client);
      for (let index = 0; index < MAX_SAVED_TREES; index++) {
        await client.post(pathOf(boardId), { name: `Tree ${index}`, spots: {}, groups: [] });
      }
      const refused = await client.post(pathOf(boardId), { name: "More", spots: {}, groups: [] });
      expect(refused.status).toBe(409);
    });
  });
});
