import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import { addMember, hasTestDatabase, seedBoard, seedCards, useRollbackClient } from "../testing";

interface TagBody {
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

interface CardBody {
  readonly id: string;
  readonly tagIds: string[];
  readonly revision: string;
  readonly updatedAt: string;
}

async function makeTag(
  client: InProcessClient,
  workspaceId: string,
  body: { name: string; color?: string },
): Promise<TagBody> {
  const response = await client.post<TagBody>(`/workspaces/${workspaceId}/tags`, body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body;
}

async function tagNames(client: InProcessClient, workspaceId: string): Promise<string[]> {
  const response = await client.get<{ items: TagBody[] }>(`/workspaces/${workspaceId}/tags`);
  return response.body.items.map((tag) => tag.name);
}

describe.skipIf(!hasTestDatabase)("tag routes", () => {
  const withClient = useRollbackClient();

  it("makes tags in colors apart, lists them by name and refuses names taken", async () => {
    await withClient(async (client) => {
      const { workspaceId } = await seedBoard(client);
      const ui = await makeTag(client, workspaceId, { name: "ui" });
      const bug = await makeTag(client, workspaceId, { name: "Bug" });
      const docs = await makeTag(client, workspaceId, { name: "docs", color: "gray" });

      expect([ui.color, bug.color, docs.color]).toEqual(["red", "orange", "gray"]);
      expect(await tagNames(client, workspaceId)).toEqual(["Bug", "docs", "ui"]);
      const taken = await client.post(`/workspaces/${workspaceId}/tags`, { name: " bug " });
      expect(taken.status).toBe(400);
      expect(JSON.stringify(taken.body)).toContain("Another tag of this workspace is named bug.");
      const comma = await client.post(`/workspaces/${workspaceId}/tags`, { name: "a,b" });
      expect(comma.status).toBe(400);
      expect(JSON.stringify(comma.body)).toContain("Tag names can't hold commas.");
    });
  });

  it("lets every member rename, recolor and delete tags", async () => {
    await withClient(async (owner, { signUp }) => {
      const { workspaceId } = await seedBoard(owner);
      const member = await signUp("Member");
      await addMember(owner, workspaceId, member, "member");
      const tag = await makeTag(member, workspaceId, { name: "bug" });
      await makeTag(owner, workspaceId, { name: "ui" });

      const renamed = await member.patch<TagBody>(`/tags/${tag.id}`, {
        name: "defect",
        color: "purple",
      });
      expect(renamed.body).toEqual({ id: tag.id, name: "defect", color: "purple" });
      const taken = await member.patch(`/tags/${tag.id}`, { name: "UI" });
      expect(taken.status).toBe(400);
      expect((await member.delete(`/tags/${tag.id}`)).status).toBe(204);
      expect(await tagNames(owner, workspaceId)).toEqual(["ui"]);
      expect((await member.delete(`/tags/${tag.id}`)).status).toBe(404);
    });
  });

  it("gives cards tags of their workspace, which their board lists", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const ui = await makeTag(client, workspaceId, { name: "ui" });
      const bug = await makeTag(client, workspaceId, { name: "bug" });

      const created = await client.post<CardBody>(`/boards/${boardId}/cards`, {
        title: "Tagged",
        columnId: columnIds[0],
        tagIds: [ui.id, bug.id],
      });
      expect(created.status).toBe(201);
      // By name.
      expect(created.body.tagIds).toEqual([bug.id, ui.id]);

      const retagged = await client.patch<CardBody>(`/cards/${created.body.id}`, {
        tagIds: [ui.id],
      });
      expect(retagged.status).toBe(200);
      expect(retagged.body.tagIds).toEqual([ui.id]);
      expect(retagged.body.revision).toBe(created.body.revision);
      expect(Date.parse(retagged.body.updatedAt)).toBeGreaterThanOrEqual(
        Date.parse(created.body.updatedAt),
      );

      const board = await client.get<{ tags: TagBody[]; cards: CardBody[] }>(`/boards/${boardId}`);
      expect(board.body.tags.map((tag) => tag.name)).toEqual(["bug", "ui"]);
      expect(board.body.cards[0]?.tagIds).toEqual([ui.id]);

      expect((await client.delete(`/tags/${ui.id}`)).status).toBe(204);
      const card = await client.get<CardBody>(`/cards/${created.body.id}`);
      expect(card.body.tagIds).toEqual([]);
    });
  });

  it("refuses tags of another workspace on a card", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client, "Mine");
      const other = await seedBoard(client, "Other");
      const stranger = await makeTag(client, other.workspaceId, { name: "elsewhere" });
      const [cardId] = await seedCards(client, boardId, columnIds[0], ["Card"]);

      const response = await client.patch(`/cards/${cardId}`, { tagIds: [stranger.id] });
      expect(response.status).toBe(400);
      expect(JSON.stringify(response.body)).toContain("Must be tags of the card's workspace");
      const created = await client.post(`/boards/${boardId}/cards`, {
        title: "Smuggled",
        columnId: columnIds[0],
        tagIds: [stranger.id],
      });
      expect(created.status).toBe(400);
    });
  });
});
