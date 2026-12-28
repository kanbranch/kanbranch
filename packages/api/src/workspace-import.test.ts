import { historyEntries, importedAuthors, users, verifications } from "@kanbranch/db";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { InProcessClient } from "./in-process-client";
import { DEFAULT_LIMITS } from "./limits";
import { createRouter, type Problem, ProblemError } from "./problem";
import { importGuard } from "./routes/workspaces";
import { isUserWithoutSignIn } from "./store/agents";
import {
  addAgent,
  hasTestDatabase,
  type Ids,
  seedBoard,
  seedCards,
  useRollbackClient,
} from "./testing";
import type { ExportedCard, WorkspaceExport } from "./workspace-export";
import { importIssues } from "./workspace-import";

const AT = "2026-12-24T10:00:00.000Z";

function card(number: number, fields: Partial<ExportedCard> = {}): ExportedCard {
  return {
    number,
    title: `Card ${number}`,
    description: "",
    prerequisites: [],
    unlockCondition: null,
    priority: null,
    complexity: null,
    tags: [],
    createdAt: AT,
    createdBy: null,
    updatedAt: AT,
    updatedBy: null,
    arrivedAt: AT,
    ...fields,
  };
}

/** An export of one board, with `cards` in its only column. */
function exportOf(...cards: ExportedCard[]): WorkspaceExport {
  return {
    format: "kanbranch-workspace",
    version: 1,
    exportedAt: AT,
    workspace: {
      name: "Acme",
      description: "",
      createdAt: AT,
      lastCardNumber: cards.length,
      newBoardColumns: null,
      levels: { priority: [{ name: "High", color: "red" }], complexity: [] },
      tags: [{ name: "ui", color: "teal" }],
    },
    boards: [
      {
        name: "Board",
        lockPolicy: "block",
        createdAt: AT,
        levels: { priority: null, complexity: null },
        columns: [{ name: "To do", category: "not_started", cards }],
        history: [],
      },
    ],
  };
}

const messages = (file: WorkspaceExport) =>
  importIssues(file, DEFAULT_LIMITS).map(({ message }) => message);

describe("importIssues", () => {
  it("finds none in a file whose parts fit together", () => {
    const rule = { type: "cardDone", card: "#1" } as const;
    expect(
      messages(
        exportOf(
          card(1, { priority: "High", tags: ["ui"] }),
          card(2, { prerequisites: [1], unlockCondition: rule }),
        ),
      ),
    ).toEqual([]);
  });

  it("tells of numbers used twice or after the last one given", () => {
    expect(messages(exportOf(card(1), card(1)))).toEqual(["Two cards have the number #1."]);
    expect(messages(exportOf(card(2)))).toEqual([
      "Some cards have a number after the last one given.",
    ]);
  });

  it("tells of levels and tags that are missing or there twice", () => {
    const file = exportOf(card(1, { priority: "Low", complexity: "High", tags: ["api"] }));
    file.workspace.tags.push({ name: "UI", color: "red" });

    expect(messages(file)).toEqual([
      'The tag "ui" is there twice.',
      'Card #1 has a priority its board lacks: "Low".',
      'Card #1 has a complexity its board lacks: "High".',
      'Card #1 has a tag the workspace lacks: "api".',
    ]);
  });

  it("tells of links to nowhere, loops and rules on cards that aren't required", () => {
    expect(messages(exportOf(card(1, { prerequisites: [7] })))).toEqual([
      "Card #1 requires #7, which is not on its board.",
    ]);
    expect(
      messages(exportOf(card(1, { prerequisites: [2] }), card(2, { prerequisites: [1] }))),
    ).toEqual([expect.stringMatching(/^Its cards require each other: #\d, #\d, #\d\.$/)]);
    expect(
      messages(exportOf(card(1), card(2, { unlockCondition: { type: "cardDone", card: "#1" } }))),
    ).toEqual(["The rule of card #2 names cards it doesn't require: #1."]);
  });

  it("tells of more cards than a board may have", () => {
    const cards = Array.from({ length: 10_001 }, (_, index) => card(index + 1));
    expect(messages(exportOf(...cards))[0]).toBe("It has 10001 cards, and may have 10000.");
  });

  it("stops looking after a hundred problems", () => {
    const strangers = Array.from({ length: 1000 }, (_, index) => index + 2);
    expect(messages(exportOf(card(1, { prerequisites: strangers })))).toHaveLength(100);
  });
});

describe.skipIf(!hasTestDatabase)("workspace import", () => {
  const withClient = useRollbackClient();

  async function exported(client: InProcessClient, workspaceId: string): Promise<WorkspaceExport> {
    const { status, body } = await client.get<WorkspaceExport>(`/workspaces/${workspaceId}/export`);
    expect(status, JSON.stringify(body)).toBe(200);
    return body;
  }

  /** The id of the workspace made from `file`. */
  async function imported(client: InProcessClient, file: WorkspaceExport): Promise<string> {
    const { status, body } = await client.post<Ids>("/workspaces/import", file);
    expect(status, JSON.stringify(body)).toBe(201);
    return body.id;
  }

  /** A workspace using most of what an export holds. */
  async function seedWorkspace(client: InProcessClient): Promise<string> {
    const { workspaceId, boardId, columnIds } = await seedBoard(client, "Launch");
    const [todo, doing] = columnIds;
    const [plan = "", build = "", gone = ""] = await seedCards(client, boardId, todo, [
      "Plan",
      "Build",
      "Gone",
    ]);
    const tag = await client.post<Ids>(`/workspaces/${workspaceId}/tags`, { name: "ui" });
    await client.put(`/boards/${boardId}/scales/priority`, {});
    const board = await client.get<{
      scales: Record<"priority" | "complexity", { levels: Ids[] }>;
    }>(`/boards/${boardId}`);
    await client.patch(`/cards/${build}`, {
      description: "After #1",
      priorityId: board.body.scales.priority.levels[1]?.id,
      complexityId: board.body.scales.complexity.levels[1]?.id,
      tagIds: [tag.body.id],
      prerequisiteIds: [plan, gone],
      unlockCondition: {
        type: "atLeast",
        count: 1,
        conditions: [plan, gone].map((id) => ({ type: "cardDone", card: id })),
      },
    });
    await client.post(`/cards/${plan}/move`, { columnId: doing });
    await client.delete(`/cards/${gone}`);
    return workspaceId;
  }

  it("makes a workspace that exports the same again", async () => {
    await withClient(async (client) => {
      const original = await exported(client, await seedWorkspace(client));

      const copyId = await imported(client, original);

      expect(await exported(client, copyId)).toEqual({
        ...original,
        exportedAt: expect.any(String),
      });
    });
  });

  it("is the importer's, who can go on working on it", async () => {
    await withClient(async (client, { signUp }) => {
      const file = await exported(client, await seedWorkspace(client));
      const bea = await signUp("Bea");

      const workspaceId = await imported(bea, file);

      expect((await client.get(`/workspaces/${workspaceId}`)).status).toBe(404);
      const members = await bea.get<{ items: { userId: string; role: string }[] }>(
        `/workspaces/${workspaceId}/members`,
      );
      expect(members.body.items.map(({ userId, role }) => [userId, role])).toEqual([
        [bea.userId, "owner"],
      ]);
      const boards = await bea.get<{ items: Ids[] }>(`/workspaces/${workspaceId}/boards`);
      const boardId = boards.body.items[0]?.id;
      const board = await bea.get<{ columns: Ids[]; cards: { number: number; locked: boolean }[] }>(
        `/boards/${boardId}`,
      );
      expect(board.body.cards).toMatchObject([
        { number: 2, locked: true },
        { number: 1, locked: false },
      ]);
      const added = await bea.post<{ number: number }>(`/boards/${boardId}/cards`, {
        title: "Next",
        columnId: board.body.columns[0]?.id,
      });
      expect(added.body.number).toBe(4);
    });
  });

  it("names the authors without linking them to accounts here, or letting anyone be them", async () => {
    await withClient(async (client, { db }) => {
      const source = await seedWorkspace(client);
      await addAgent(client, source, "member");
      const file = await exported(client, source);
      const [first] = file.boards[0]?.history ?? [];
      if (first !== undefined) {
        first.by = { name: "Robot", kind: "agent" };
      }

      const workspaceId = await imported(client, file);

      const boards = await client.get<{ items: Ids[] }>(`/workspaces/${workspaceId}/boards`);
      const history = await client.get<{
        items: { actor: Ids & { name: string; kind: string } }[];
      }>(`/boards/${boards.body.items[0]?.id}/history`);
      const actors = history.body.items.map(({ actor }) => actor);
      expect(actors.at(-1)).toMatchObject({ name: "Robot", kind: "agent" });
      expect(actors[0]).toMatchObject({ name: "Ada", kind: "person" });
      expect(actors.map(({ id }) => id)).not.toContain(client.userId);

      const authors = await db
        .select({ id: users.id, email: users.email })
        .from(importedAuthors)
        .innerJoin(users, eq(users.id, importedAuthors.userId))
        .where(eq(importedAuthors.workspaceId, workspaceId));
      expect(authors).toHaveLength(2);
      for (const { id, email } of authors) {
        expect(email).toMatch(/@kanbranch\.invalid$/);
        expect(await isUserWithoutSignIn(db, id)).toBe(true);
      }
      const agents = await client.get<{ items: Ids[] }>(`/workspaces/${workspaceId}/agents`);
      expect(agents.body.items).toEqual([]);

      expect((await client.delete(`/workspaces/${workspaceId}`)).status).toBe(204);
      const ids = authors.map(({ id }) => id);
      expect(await db.select().from(users).where(inArray(users.id, ids))).toEqual([]);
    });
  });

  it("gives imported authors no password reset link", async () => {
    await withClient(async (client, { db, fetch }) => {
      await imported(client, exportOf(card(1, { createdBy: { name: "Bea", kind: "person" } })));
      const [author] = await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .innerJoin(importedAuthors, eq(importedAuthors.userId, users.id));

      await fetch(
        new Request("http://127.0.0.1:5173/api/auth/request-password-reset", {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: "http://127.0.0.1:5173" },
          body: JSON.stringify({ email: author?.email, redirectTo: "/reset-password" }),
        }),
      );

      expect(
        await db
          .select()
          .from(verifications)
          .where(eq(verifications.value, author?.id ?? "")),
      ).toEqual([]);
    });
  });

  it("refuses files that are no export, from another version, or that don't fit together", async () => {
    await withClient(async (client) => {
      const refusal = async (file: unknown) => {
        const { status, body } = await client.post<Problem>("/workspaces/import", file);
        expect(status).toBe(400);
        return body.issues?.[0];
      };

      expect(await refusal({ name: "kanbranch" })).toEqual({
        path: "format",
        message: "This is not a workspace exported by KanBranch.",
      });
      expect(await refusal({ ...exportOf(), version: 2 })).toMatchObject({ path: "version" });
      expect(await refusal(exportOf(card(1, { prerequisites: [2] })))).toEqual({
        path: "boards.0",
        message: "Card #1 requires #2, which is not on its board.",
      });
      const { body } = await client.get<{ items: Ids[] }>("/workspaces");
      expect(body.items).toEqual([]);
    });
  });

  it("tells of one wrong item per list, however many there are", async () => {
    await withClient(async (client) => {
      const many = <Item>(item: Item) => Array.from({ length: 200_000 }, () => item);
      const wrongCard = (fields: object) => exportOf({ ...card(1), ...fields });
      const files: unknown[] = [
        { boards: many(0) },
        { ...exportOf(), boards: many({}) },
        wrongCard({ prerequisites: many(0) }),
        wrongCard({ tags: many(0) }),
        wrongCard({ unlockCondition: { type: "all", conditions: many(0) } }),
      ];
      for (const file of files) {
        const { status, body } = await client.post<Problem>("/workspaces/import", file);
        expect(status).toBe(400);
        expect(body.issues?.length).toBeLessThan(20);
      }

      const unknown = Object.fromEntries(many(0).map((value, index) => [`key ${index}`, value]));
      const { body } = await client.post<Problem>("/workspaces/import", unknown);
      expect(JSON.stringify(body).length).toBeLessThan(5000);
    });
  });

  it("is only for people with a confirmed email, a number of times an hour", async () => {
    await withClient(async (client, { signUp }) => {
      const unconfirmed = await signUp("Grace", { emailVerified: false });
      expect(await unconfirmed.post("/workspaces/import", exportOf())).toMatchObject({
        status: 403,
        body: { detail: expect.stringContaining("Confirm your email") },
      });

      const statuses: number[] = [];
      for (let count = 0; count < 21; count++) {
        statuses.push((await client.post("/workspaces/import", {})).status);
      }
      expect(statuses).toEqual([...Array(20).fill(400), 429]);
      expect((await (await signUp("Bob")).post("/workspaces/import", {})).status).toBe(400);
    });
  });

  it("takes one import at a time from each person", async () => {
    await withClient(async ({ userId }, { db }) => {
      const started = Promise.withResolvers<void>();
      const finish = Promise.withResolvers<void>();
      const app = createRouter();
      app.use((c, next) => {
        c.set("principal", { userId, kind: "person" });
        return next();
      });
      app.use(importGuard({ db, limits: DEFAULT_LIMITS }));
      app.post("/", async (c) => {
        started.resolve();
        await finish.promise;
        return c.body(null, 204);
      });
      app.onError((error, c) => c.body(null, error instanceof ProblemError ? error.status : 500));
      const send = () => Promise.resolve(app.request("/", { method: "POST" }));

      const first = send();
      await started.promise;
      expect((await send()).status).toBe(429);
      finish.resolve();
      expect((await first).status).toBe(204);
      expect((await send()).status).toBe(204);
    });
  });

  it("is not for agents", async () => {
    await withClient(async (client, { withToken }) => {
      const { workspaceId } = await seedBoard(client);
      const agent = withToken((await addAgent(client, workspaceId, "admin")).secret);

      expect((await agent.post("/workspaces/import", exportOf())).status).toBe(403);
    });
  });

  it("takes thousands of cards, in a body over the usual limit", async () => {
    await withClient(async (client, { db }) => {
      const cards = Array.from({ length: 2500 }, (_, index) =>
        card(index + 1, {
          description: "Long enough to pass a megabyte. ".repeat(15),
          prerequisites: index === 0 ? [] : [index],
          tags: ["ui"],
        }),
      );
      const file = exportOf(...cards);
      file.boards[0]?.history.push(
        ...cards.map(({ number, title }) => ({
          at: AT,
          by: null,
          change: { kind: "cardAdded" as const, card: { number, title }, column: "To do" },
        })),
      );
      expect(JSON.stringify(file).length).toBeGreaterThan(1024 * 1024);

      const workspaceId = await imported(client, file);

      const entries = await db
        .select({ change: historyEntries.change })
        .from(historyEntries)
        .where(eq(historyEntries.workspaceId, workspaceId))
        .orderBy(historyEntries.id);
      expect(entries.map(({ change }) => "card" in change && change.card.number)).toEqual(
        cards.map(({ number }) => number),
      );
    });
  });
});
