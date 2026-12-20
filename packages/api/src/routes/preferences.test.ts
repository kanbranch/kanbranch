import { preferences } from "@kanbranch/db";
import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import { addMember, hasTestDatabase, seedBoard, useRollbackClient } from "../testing";
import { MAX_PREFERENCES } from "./preferences";

interface PreferenceBody {
  readonly name: string;
  readonly workspaceId: string | null;
  readonly boardId: string | null;
  readonly value: string;
  readonly updatedAt: string;
}

async function listed(client: InProcessClient): Promise<PreferenceBody[]> {
  const response = await client.get<{ items: PreferenceBody[] }>("/preferences");
  expect(response.status).toBe(200);
  return response.body.items;
}

function owners(items: readonly PreferenceBody[]) {
  return items.map(({ name, workspaceId, boardId, value }) => ({
    name,
    workspaceId,
    boardId,
    value,
  }));
}

describe.skipIf(!hasTestDatabase)("preference routes", () => {
  const withClient = useRollbackClient();

  it("keeps the account's, a workspace's and a board's apart, and replaces their values", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId } = await seedBoard(client);
      expect(await listed(client)).toEqual([]);

      const set = await client.put<PreferenceBody>("/preferences/order", { value: "[1]" });
      expect(set.status).toBe(200);
      expect(set.body).toMatchObject({ name: "order", workspaceId: null, boardId: null });
      await client.put(`/workspaces/${workspaceId}/preferences/order`, { value: "[2]" });
      await client.put(`/boards/${boardId}/preferences/order`, { value: "[3]" });
      await client.put("/preferences/order", { value: "[4]" });

      expect(owners(await listed(client))).toEqual(
        expect.arrayContaining([
          { name: "order", workspaceId: null, boardId: null, value: "[4]" },
          { name: "order", workspaceId, boardId: null, value: "[2]" },
          { name: "order", workspaceId, boardId, value: "[3]" },
        ]),
      );
      expect(await listed(client)).toHaveLength(3);
    });
  });

  it("shows each account only its own, and hides other workspaces and boards", async () => {
    await withClient(async (ada, { signUp }) => {
      const { workspaceId, boardId } = await seedBoard(ada);
      await ada.put("/preferences/order", { value: "ada" });
      const bob = await signUp("Bob");

      expect(await listed(bob)).toEqual([]);
      const workspace = await bob.put(`/workspaces/${workspaceId}/preferences/order`, {
        value: "",
      });
      expect(workspace.status).toBe(404);
      const board = await bob.put(`/boards/${boardId}/preferences/order`, { value: "" });
      expect(board.status).toBe(404);

      await addMember(ada, workspaceId, bob, "member");
      expect((await bob.put(`/boards/${boardId}/preferences/order`, { value: "bob" })).status).toBe(
        200,
      );
      expect((await listed(ada)).map((item) => item.value)).toEqual(["ada"]);
    });
  });

  it("refuses names and values it can't keep", async () => {
    await withClient(async (client) => {
      for (const name of ["Order", "1st", "lane_widths", "a".repeat(64)]) {
        const response = await client.put(`/preferences/${name}`, { value: "" });
        expect(response.status, name).toBe(400);
      }
      expect((await client.put("/preferences/order", { value: 3 })).status).toBe(400);
      expect((await client.put("/preferences/order", { value: "", extra: 1 })).status).toBe(400);
      const long = await client.put("/preferences/order", { value: "x".repeat(16 * 1024 + 1) });
      expect(long.status).toBe(400);
      expect(await listed(client)).toEqual([]);
    });
  });

  it("refuses a new preference past the limit, but changes those there are", async () => {
    await withClient(async (client, { db }) => {
      await db.insert(preferences).values(
        Array.from({ length: MAX_PREFERENCES }, (_, index) => ({
          userId: client.userId,
          name: `kept-${index}`,
          value: "",
        })),
      );

      const added = await client.put("/preferences/one-more", { value: "" });
      expect(added.status).toBe(409);
      expect((await client.put("/preferences/kept-0", { value: "new" })).status).toBe(200);
    });
  });

  it("forgets a board's when it is deleted, and a workspace's when the viewer leaves", async () => {
    await withClient(async (ada, { signUp }) => {
      const { workspaceId, boardId } = await seedBoard(ada);
      const other = await ada.post<{ id: string }>(`/workspaces/${workspaceId}/boards`, {
        name: "Other",
      });
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "member");
      await bob.put("/preferences/order", { value: "" });
      await bob.put(`/workspaces/${workspaceId}/preferences/order`, { value: "" });
      await bob.put(`/boards/${boardId}/preferences/widths`, { value: "" });
      await bob.put(`/boards/${other.body.id}/preferences/widths`, { value: "" });

      expect((await ada.delete(`/boards/${boardId}`)).status).toBe(204);
      expect(owners(await listed(bob)).map((item) => item.boardId)).toEqual(
        expect.arrayContaining([null, null, other.body.id]),
      );
      expect(await listed(bob)).toHaveLength(3);

      expect((await bob.delete(`/workspaces/${workspaceId}/members/${bob.userId}`)).status).toBe(
        204,
      );
      expect(owners(await listed(bob))).toEqual([
        { name: "order", workspaceId: null, boardId: null, value: "" },
      ]);
    });
  });
});
