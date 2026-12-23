import { describe, expect, it } from "vitest";
import type { InProcessClient } from "../in-process-client";
import { insertCard } from "../store/cards";
import {
  addAgent,
  addMember,
  hasTestDatabase,
  seedBoard,
  seedCards,
  useRollbackClient,
} from "../testing";

interface Scale {
  readonly kind: string;
  readonly boardId: string | null;
  readonly levels: { id: string; name: string }[];
}

async function titlesIn(
  client: InProcessClient,
  boardId: string,
  columnId: string,
): Promise<string[]> {
  const board = await client.get<{ cards: { title: string; columnId: string }[] }>(
    `/boards/${boardId}`,
  );
  return board.body.cards.filter((card) => card.columnId === columnId).map((card) => card.title);
}

describe.skipIf(!hasTestDatabase)("card routes", () => {
  const withClient = useRollbackClient();

  it("creates a card last in its column, or before a named card", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo] = columnIds;
      const [first] = await seedCards(client, boardId, todo, ["First", "Last"]);

      const created = await client.post(`/boards/${boardId}/cards`, {
        title: "Urgent",
        description: "Do this before anything else.",
        columnId: todo,
        beforeId: first,
      });
      expect(created).toMatchObject({
        status: 201,
        body: { title: "Urgent", description: "Do this before anything else.", columnId: todo },
      });
      expect(await titlesIn(client, boardId, todo)).toEqual(["Urgent", "First", "Last"]);
    });
  });

  it("numbers cards across the workspace's boards, never giving a number twice", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const other = await client.post<{ id: string; columns: { id: string }[] }>(
        `/workspaces/${workspaceId}/boards`,
        { name: "Other" },
      );
      const elsewhere = await seedBoard(client, "Elsewhere");
      const numberOf = async (cardBoardId: string, columnId: string, title: string) =>
        (await client.post<{ number: number }>(`/boards/${cardBoardId}/cards`, { title, columnId }))
          .body.number;

      expect(await numberOf(boardId, columnIds[0], "First")).toBe(1);
      expect(await numberOf(other.body.id, other.body.columns[0]?.id ?? "", "Second")).toBe(2);
      expect(await numberOf(elsewhere.boardId, elsewhere.columnIds[0], "Own count")).toBe(1);

      const [doomed] = await seedCards(client, boardId, columnIds[0], ["Doomed"]);
      await client.delete(`/cards/${doomed}`);
      expect(await numberOf(boardId, columnIds[0], "After the deleted #3")).toBe(4);
    });
  });

  it("finds a card by its workspace and number, whatever its board", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const other = await client.post<{ id: string; columns: { id: string }[] }>(
        `/workspaces/${workspaceId}/boards`,
        { name: "Other" },
      );
      await seedCards(client, boardId, columnIds[0], ["First"]);
      const [second] = await seedCards(client, other.body.id, other.body.columns[0]?.id ?? "", [
        "Second",
      ]);
      const elsewhere = await seedBoard(client, "Elsewhere");

      expect(await client.get(`/workspaces/${workspaceId}/cards/2`)).toMatchObject({
        status: 200,
        body: { id: second, number: 2, title: "Second", boardId: other.body.id, locked: false },
      });
      expect(await client.get(`/workspaces/${elsewhere.workspaceId}/cards/2`)).toMatchObject({
        status: 404,
        body: { detail: "Card #2 does not exist." },
      });
      expect((await client.get(`/workspaces/${workspaceId}/cards/two`)).status).toBe(400);
      expect((await client.get(`/workspaces/${workspaceId}/cards/0`)).status).toBe(400);
    });
  });

  it("rates cards with the levels of their board's scales, by default the workspace's", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const board = await client.get<{ scales: Record<string, Scale> }>(`/boards/${boardId}`);
      const { priority, complexity } = board.body.scales;
      expect(priority).toMatchObject({ kind: "priority", boardId: null });
      expect(priority?.levels.map((level) => level.name)).toEqual([
        "Low",
        "Medium",
        "High",
        "Urgent",
      ]);
      expect(complexity?.levels.map((level) => level.name)).toEqual(["XS", "S", "M", "L", "XL"]);
      const high = priority?.levels[2]?.id;
      const small = complexity?.levels[1]?.id;

      const created = await client.post<{ id: string }>(`/boards/${boardId}/cards`, {
        title: "Rated",
        columnId: columnIds[0],
        priorityId: high,
      });
      expect(created.body).toMatchObject({ priorityId: high, complexityId: null });

      const cardId = created.body.id;
      expect(
        (await client.patch(`/cards/${cardId}`, { priorityId: null, complexityId: small })).body,
      ).toMatchObject({ priorityId: null, complexityId: small });
      expect((await client.patch(`/cards/${cardId}`, { title: "Renamed" })).body).toMatchObject({
        priorityId: null,
        complexityId: small,
      });
    });
  });

  it("refuses a level of another scale or another workspace", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const elsewhere = await seedBoard(client, "Elsewhere");
      const levelsOf = async (id: string) =>
        (await client.get<{ scales: Record<string, Scale> }>(`/boards/${id}`)).body.scales;
      const here = await levelsOf(boardId);
      const there = await levelsOf(elsewhere.boardId);
      const [cardId] = await seedCards(client, boardId, columnIds[0], ["Card"]);

      const wrongKind = await client.patch(`/cards/${cardId}`, {
        priorityId: here.complexity?.levels[0]?.id,
      });
      expect(wrongKind).toMatchObject({
        status: 400,
        body: {
          issues: [
            {
              path: "priorityId",
              message: "Must be a priority level of the card's board, or null.",
            },
          ],
        },
      });
      const otherWorkspace = await client.post(`/boards/${boardId}/cards`, {
        title: "Rated elsewhere",
        columnId: columnIds[0],
        complexityId: there.complexity?.levels[0]?.id,
      });
      expect(otherWorkspace).toMatchObject({
        status: 400,
        body: { issues: [{ path: "complexityId" }] },
      });
    });
  });

  it("uses no number for a card the database refuses", async () => {
    await withClient(async (client, { db }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const [todo] = columnIds;
      await seedCards(client, boardId, todo, ["First"]);

      // What a request that lost a race to the column's delete sends.
      const raced = insertCard(db, {
        workspaceId,
        boardId,
        columnId: crypto.randomUUID(),
        title: "Raced",
        createdBy: client.userId,
      });
      await expect(raced).rejects.toThrow();

      const created = await client.post(`/boards/${boardId}/cards`, {
        title: "Second",
        columnId: todo,
      });
      expect(created.body).toMatchObject({ number: 2 });
    });
  });

  it("names the part of the request whose fields are invalid", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const [cardId] = await seedCards(client, boardId, columnIds[0], ["Card"]);

      expect(await client.patch("/cards/not-an-id", { title: "Title" })).toMatchObject({
        status: 400,
        body: { detail: "Invalid request path.", issues: [{ path: "cardId" }] },
      });
      expect(await client.patch(`/cards/${cardId}`, { title: 5 })).toMatchObject({
        status: 400,
        body: { detail: "Invalid request body.", issues: [{ path: "title" }] },
      });
      expect(await client.get(`/workspaces/${workspaceId}/cards?limit=many`)).toMatchObject({
        status: 400,
        body: { detail: "Invalid request query.", issues: [{ path: "limit" }] },
      });
    });
  });

  it("rejects a column from another board", async () => {
    await withClient(async (client) => {
      const home = await seedBoard(client, "Home");
      const away = await seedBoard(client, "Away");
      const response = await client.post(`/boards/${home.boardId}/cards`, {
        title: "Lost",
        columnId: away.columnIds[0],
      });
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ issues: [{ path: "columnId" }] });
    });
  });

  it("edits a card's title and description", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [cardId] = await seedCards(client, boardId, columnIds[0], ["Draft"]);

      const updated = await client.patch(`/cards/${cardId}`, {
        title: "Final",
        description: "Details",
      });
      expect(updated).toMatchObject({
        status: 200,
        body: { title: "Final", description: "Details" },
      });
      expect((await client.get(`/cards/${cardId}`)).body).toEqual(updated.body);
    });
  });

  it("tells who added a card and who last changed it, people or agents", async () => {
    await withClient(async (ada, { signUp, withToken }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(ada);
      const [todo, doing] = columnIds;
      const [cardId] = await seedCards(ada, boardId, todo, ["Shared"]);
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "member");
      const robot = await addAgent(ada, workspaceId, "member", "Robot");
      const card = `/cards/${cardId}`;

      expect((await ada.get(card)).body).toMatchObject({
        createdBy: ada.userId,
        updatedBy: ada.userId,
      });
      const edited = await withToken(robot.secret).patch(card, { title: "Edited" });
      expect(edited.body).toMatchObject({ createdBy: ada.userId, updatedBy: robot.agentId });
      const moved = await bob.post(`${card}/move`, { columnId: doing });
      expect(moved.body).toMatchObject({ updatedBy: bob.userId });
      await withToken(robot.secret).patch(card, { tagIds: [] });

      const board = await ada.get<{ contributors: unknown[] }>(`/boards/${boardId}`);
      expect(board.body.contributors).toEqual([
        { id: ada.userId, name: "Ada", kind: "person" },
        { id: robot.agentId, name: "Robot", kind: "agent" },
      ]);

      expect((await ada.delete(`/agents/${robot.agentId}`)).status).toBe(204);
      expect((await ada.get(card)).body).toMatchObject({ createdBy: ada.userId, updatedBy: null });
      const after = await ada.get<{ contributors: unknown[] }>(`/boards/${boardId}`);
      expect(after.body.contributors).toEqual([{ id: ada.userId, name: "Ada", kind: "person" }]);
    });
  });

  it("edits a card only if it is as the writer read it, when told its revision", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [cardId = "", otherId = ""] = await seedCards(client, boardId, columnIds[0], [
        "Draft",
        "Other",
      ]);
      const read = await client.get<{ revision: string }>(`/cards/${cardId}`);
      const { revision } = read.body;

      // Moving and rating a card leave its revision as it was.
      await client.post(`/cards/${cardId}/move`, { columnId: columnIds[1] });
      const unchanged = await client.patch<{ revision: string }>(
        `/cards/${cardId}`,
        { description: "Mine" },
        { "If-Match": `"${revision}"` },
      );
      expect(unchanged.status).toBe(200);
      expect(unchanged.body.revision).not.toBe(revision);

      // Someone else's edit since then is not overwritten.
      await client.patch(`/cards/${cardId}`, { description: "Theirs" });
      const stale = await client.patch(
        `/cards/${cardId}`,
        { description: "Mine again" },
        { "If-Match": `"${unchanged.body.revision}"` },
      );
      const now = await client.get<{ revision: string; description: string }>(`/cards/${cardId}`);
      expect(stale).toMatchObject({
        status: 412,
        body: { type: "/problems/card-changed", revision: now.body.revision },
      });
      expect(now.body.description).toBe("Theirs");

      // Without If-Match, the edit replaces it; another card's revision doesn't count.
      const other = await client.get<{ revision: string }>(`/cards/${otherId}`);
      const wrong = await client.patch(
        `/cards/${cardId}`,
        { title: "Final" },
        { "If-Match": `"${other.body.revision}"` },
      );
      expect(wrong.status).toBe(412);
      const forced = await client.patch(`/cards/${cardId}`, { description: "Mine again" });
      expect(forced).toMatchObject({ status: 200, body: { description: "Mine again" } });
    });
  });

  it("moves a card within its column and across columns", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo, doing] = columnIds;
      const [first, second, third] = await seedCards(client, boardId, todo, ["A", "B", "C"]);
      const [busy] = await seedCards(client, boardId, doing, ["Busy"]);

      await client.post(`/cards/${third}/move`, { columnId: todo, beforeId: first });
      expect(await titlesIn(client, boardId, todo)).toEqual(["C", "A", "B"]);

      const moved = await client.post(`/cards/${second}/move`, { columnId: doing, beforeId: busy });
      expect(moved).toMatchObject({ status: 200, body: { columnId: doing } });
      expect(await titlesIn(client, boardId, todo)).toEqual(["C", "A"]);
      expect(await titlesIn(client, boardId, doing)).toEqual(["B", "Busy"]);
    });
  });

  it("lists a workspace's cards across its boards, or those with every word given", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const [todo, doing] = columnIds;
      const other = await client.post<{ id: string; columns: { id: string }[] }>(
        `/workspaces/${workspaceId}/boards`,
        { name: "Other" },
      );
      const elsewhere = await seedBoard(client, "Elsewhere");
      const add = (cardBoardId: string, columnId: string, title: string, description = "") =>
        client.post(`/boards/${cardBoardId}/cards`, { title, description, columnId });
      await add(boardId, doing, "Write docs", "Explain what a LOGIN error says.");
      await add(boardId, todo, "Fix the login error");
      await add(other.body.id, other.body.columns[0]?.id ?? "", "Login page");
      await add(elsewhere.boardId, elsewhere.columnIds[0], "Login error elsewhere");
      type Found = { items: { title: string; boardName: string; category: string }[] };
      const find = async (query: string) =>
        (await client.get<Found>(`/workspaces/${workspaceId}/cards${query}`)).body.items;

      expect(await find("?q=error%20Login")).toEqual([
        expect.objectContaining({
          title: "Fix the login error",
          boardName: "Board",
          category: "not_started",
        }),
        expect.objectContaining({ title: "Write docs", boardName: "Board", category: "active" }),
      ]);
      expect((await find("?limit=2")).map(({ title }) => title)).toEqual([
        "Login page",
        "Fix the login error",
      ]);
      expect(await find("?q=%25")).toEqual([]);
      expect((await client.get(`/workspaces/${workspaceId}/cards?limit=0`)).status).toBe(400);
    });
  });

  it("finds a workspace's cards with each tag given", async () => {
    await withClient(async (client) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(client);
      const tag = async (name: string) =>
        (await client.post<{ id: string }>(`/workspaces/${workspaceId}/tags`, { name })).body.id;
      const [ui, bug] = [await tag("ui"), await tag("bug")];
      const add = (title: string, tagIds: string[]) =>
        client.post(`/boards/${boardId}/cards`, { title, columnId: columnIds[0], tagIds });
      await add("Both", [ui, bug]);
      await add("Only ui", [ui]);
      await add("Bare login", []);
      const titles = async (query: string) =>
        (
          await client.get<{ items: { title: string }[] }>(
            `/workspaces/${workspaceId}/cards${query}`,
          )
        ).body.items.map(({ title }) => title);

      expect(await titles(`?tagId=${ui}`)).toEqual(["Only ui", "Both"]);
      expect(await titles(`?tagId=${ui}&tagId=${bug}`)).toEqual(["Both"]);
      expect(await titles(`?tagId=${ui}&tagId=${ui}&q=only`)).toEqual(["Only ui"]);
      const invalid = await client.get(`/workspaces/${workspaceId}/cards?tagId=ui`);
      expect(invalid.status).toBe(400);
    });
  });

  it("puts a column's cards in a new order, leaving their modification dates alone", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo, doing] = columnIds;
      const [a, , c] = await seedCards(client, boardId, todo, ["A", "B", "C", "D"]);
      const [busy] = await seedCards(client, boardId, doing, ["Busy"]);
      const datesOf = async () =>
        (
          await client.get<{ cards: { id: string; updatedAt: string }[] }>(`/boards/${boardId}`)
        ).body.cards.map(({ id, updatedAt }) => `${id} ${updatedAt}`);
      const dates = await datesOf();

      const arranged = await client.put<{ items: { title: string }[] }>(
        `/columns/${todo}/card-order`,
        { cardIds: [c, a] },
      );
      expect(arranged.status).toBe(200);
      expect(arranged.body.items.map(({ title }) => title)).toEqual(["C", "A", "B", "D"]);
      expect(await titlesIn(client, boardId, todo)).toEqual(["C", "A", "B", "D"]);
      expect((await datesOf()).toSorted()).toEqual(dates.toSorted());

      const stranger = await client.put(`/columns/${todo}/card-order`, { cardIds: [c, busy] });
      expect(stranger.status).toBe(409);
      const twice = await client.put(`/columns/${todo}/card-order`, { cardIds: [a, a] });
      expect(twice).toMatchObject({ status: 400, body: { issues: [{ path: "cardIds" }] } });
      expect(await titlesIn(client, boardId, todo)).toEqual(["C", "A", "B", "D"]);
    });
  });

  it("orders each column for each person, the cards new to their order first", async () => {
    await withClient(async (ada, { signUp }) => {
      const { workspaceId, boardId, columnIds } = await seedBoard(ada);
      const [todo, doing] = columnIds;
      const bob = await signUp("Bob");
      await addMember(ada, workspaceId, bob, "member");
      const [a, b, c] = await seedCards(ada, boardId, todo, ["A", "B", "C"]);

      // Ada placed hers as she added them, and Bob none, so he sees the newest first.
      expect(await titlesIn(ada, boardId, todo)).toEqual(["A", "B", "C"]);
      expect(await titlesIn(bob, boardId, todo)).toEqual(["C", "B", "A"]);
      expect((await bob.get(`/cards/${a}`)).body).toMatchObject({ position: null });

      await bob.put(`/columns/${todo}/card-order`, { cardIds: [a, c, b] });
      await ada.post(`/cards/${c}/move`, { columnId: todo, beforeId: a });
      expect(await titlesIn(ada, boardId, todo)).toEqual(["C", "A", "B"]);
      expect(await titlesIn(bob, boardId, todo)).toEqual(["A", "C", "B"]);

      const [busy] = await seedCards(ada, boardId, doing, ["Busy"]);
      await bob.put(`/columns/${doing}/card-order`, { cardIds: [busy] });
      await ada.post(`/cards/${b}/move`, { columnId: doing });
      expect(await titlesIn(ada, boardId, doing)).toEqual(["Busy", "B"]);
      expect(await titlesIn(bob, boardId, doing)).toEqual(["B", "Busy"]);
      await seedCards(ada, boardId, todo, ["New"]);
      expect(await titlesIn(bob, boardId, todo)).toEqual(["New", "A", "C"]);
    });
  });

  it("refuses a beforeId outside the target column", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [todo, doing] = columnIds;
      const [card, neighbour] = await seedCards(client, boardId, todo, ["A", "B"]);

      const response = await client.post(`/cards/${card}/move`, {
        columnId: doing,
        beforeId: neighbour,
      });
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ issues: [{ path: "beforeId" }] });
    });
  });

  it("deletes a card", async () => {
    await withClient(async (client) => {
      const { boardId, columnIds } = await seedBoard(client);
      const [cardId] = await seedCards(client, boardId, columnIds[0], ["Doomed"]);

      expect((await client.delete(`/cards/${cardId}`)).status).toBe(204);
      expect((await client.get(`/cards/${cardId}`)).status).toBe(404);
      expect((await client.delete(`/cards/${cardId}`)).status).toBe(404);
    });
  });
});
