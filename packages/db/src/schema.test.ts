import type { UnlockCondition } from "@kanbranch/core";
import { asc, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDatabase,
  type Database,
  type DatabaseConnection,
  violatedConstraint,
} from "./client";
import {
  agents,
  apiTokens,
  boardColumns,
  boards,
  cardPlaces,
  cards,
  cardTags,
  dependencies,
  scaleLevels,
  scales,
  tags,
  users,
  workspaceMembers,
  workspaces,
} from "./schema";

// Integration tests against the database in DATABASE_URL (see .env.example). Run
// `pnpm db:up` and `pnpm db:migrate` first. Every test rolls back, so the data stays clean.

const databaseUrl = process.env.DATABASE_URL;

class Rollback extends Error {}

describe.skipIf(databaseUrl === undefined)("schema", () => {
  let connection: DatabaseConnection;

  beforeAll(() => {
    connection = createDatabase(databaseUrl ?? "");
  });

  afterAll(async () => {
    await connection.close();
  });

  async function inRollback(work: (tx: Database) => Promise<void>): Promise<void> {
    const outcome = connection.db.transaction(async (tx) => {
      await work(tx);
      throw new Rollback();
    });
    await expect(outcome).rejects.toBeInstanceOf(Rollback);
  }

  /** Runs `write` in a savepoint and checks Postgres rejected it through `constraint`. */
  async function expectViolation(
    tx: Database,
    constraint: string,
    write: (savepoint: Database) => Promise<unknown>,
  ): Promise<void> {
    const error: unknown = await tx.transaction(write).then(
      () => undefined,
      (rejection: unknown) => rejection,
    );
    expect(error, `expected ${constraint} to reject the write`).toBeInstanceOf(Error);
    expect(violatedConstraint(error)).toBe(constraint);
  }

  /** A workspace with one board, two columns and two cards. */
  async function seedBoard(tx: Database, name = "Board") {
    const [workspace] = await tx
      .insert(workspaces)
      .values({ name: `${name} workspace` })
      .returning();
    if (workspace === undefined) throw new Error("Workspace insert returned nothing.");
    const [board] = await tx.insert(boards).values({ workspaceId: workspace.id, name }).returning();
    if (board === undefined) throw new Error("Board insert returned nothing.");
    const scope = { workspaceId: workspace.id, boardId: board.id };

    const [todo, done] = await tx
      .insert(boardColumns)
      .values([
        { ...scope, name: "To do", category: "not_started", position: "a0" },
        { ...scope, name: "Done", category: "done", position: "a1" },
      ])
      .returning();
    if (todo === undefined || done === undefined) throw new Error("Column insert failed.");

    const [first, second] = await tx
      .insert(cards)
      .values([
        { ...scope, columnId: todo.id, number: 1, title: "First" },
        { ...scope, columnId: todo.id, number: 2, title: "Second" },
      ])
      .returning();
    if (first === undefined || second === undefined) throw new Error("Card insert failed.");

    return { workspace, board, scope, todo, done, first, second };
  }

  it("generates time-ordered UUIDv7 ids", async () => {
    await inRollback(async (tx) => {
      const { first, second } = await seedBoard(tx);
      expect(first.id[14]).toBe("7");
      expect(first.id < second.id).toBe(true);
    });
  });

  it("stores an unlock condition as JSON", async () => {
    await inRollback(async (tx) => {
      const { first, second } = await seedBoard(tx);
      const condition: UnlockCondition = {
        type: "any",
        conditions: [{ type: "cardDone", card: first.id }],
      };
      await tx.update(cards).set({ unlockCondition: condition }).where(eq(cards.id, second.id));

      const [stored] = await tx.select().from(cards).where(eq(cards.id, second.id));
      expect(stored?.unlockCondition).toEqual(condition);
      expect(first.unlockCondition).toBeNull();
    });
  });

  it("sorts positions byte-wise, like JavaScript", async () => {
    await inRollback(async (tx) => {
      const { scope } = await seedBoard(tx);
      const positions = ["b", "Z", "a5", "B"];
      await tx.insert(boardColumns).values(
        positions.map((position) => ({
          ...scope,
          name: position,
          category: "active" as const,
          position,
        })),
      );

      const rows = await tx
        .select({ position: boardColumns.position })
        .from(boardColumns)
        .where(eq(boardColumns.boardId, scope.boardId))
        .orderBy(asc(boardColumns.position));
      const sorted = rows.map((row) => row.position);
      expect(sorted).toEqual(sorted.toSorted());
      expect(sorted).toEqual(["B", "Z", "a0", "a1", "a5", "b"]);
    });
  });

  it("numbers cards once per workspace", async () => {
    await inRollback(async (tx) => {
      const home = await seedBoard(tx, "Home");
      const away = await seedBoard(tx, "Away");
      expect([home.first.number, away.first.number]).toEqual([1, 1]);
      await expectViolation(tx, "cards_workspace_number_unique", (savepoint) =>
        savepoint.insert(cards).values({
          ...home.scope,
          columnId: home.todo.id,
          number: 1,
          title: "Twin",
        }),
      );
    });
  });

  it("rejects two columns with the same position on one board", async () => {
    await inRollback(async (tx) => {
      const { scope, todo } = await seedBoard(tx);
      await expectViolation(tx, "board_columns_position_unique", (savepoint) =>
        savepoint
          .insert(boardColumns)
          .values({ ...scope, name: "Twin", category: "active", position: todo.position }),
      );
    });
  });

  it("rejects a dependency between cards of different boards", async () => {
    await inRollback(async (tx) => {
      const home = await seedBoard(tx, "Home");
      const away = await seedBoard(tx, "Away");
      await expectViolation(tx, "dependencies_prerequisite_fk", (savepoint) =>
        savepoint.insert(dependencies).values({
          ...home.scope,
          prerequisiteId: away.first.id,
          dependentId: home.first.id,
        }),
      );
    });
  });

  it("rejects a card that requires itself", async () => {
    await inRollback(async (tx) => {
      const { scope, first } = await seedBoard(tx);
      await expectViolation(tx, "dependencies_not_self", (savepoint) =>
        savepoint
          .insert(dependencies)
          .values({ ...scope, prerequisiteId: first.id, dependentId: first.id }),
      );
    });
  });

  it("rejects the same dependency twice", async () => {
    await inRollback(async (tx) => {
      const { scope, first, second } = await seedBoard(tx);
      const dependency = { ...scope, prerequisiteId: first.id, dependentId: second.id };
      await tx.insert(dependencies).values(dependency);
      await expectViolation(tx, "dependencies_pk", (savepoint) =>
        savepoint.insert(dependencies).values(dependency),
      );
    });
  });

  it("rejects a card whose board belongs to another workspace", async () => {
    await inRollback(async (tx) => {
      const home = await seedBoard(tx, "Home");
      const away = await seedBoard(tx, "Away");
      await expectViolation(tx, "cards_board_fk", (savepoint) =>
        savepoint.insert(cards).values({
          workspaceId: away.workspace.id,
          boardId: home.board.id,
          columnId: home.todo.id,
          number: 3,
          title: "Smuggled",
        }),
      );
    });
  });

  it("rejects a card placed in another board's column", async () => {
    await inRollback(async (tx) => {
      const home = await seedBoard(tx, "Home");
      const away = await seedBoard(tx, "Away");
      await expectViolation(tx, "cards_column_fk", (savepoint) =>
        savepoint.insert(cards).values({
          ...home.scope,
          columnId: away.todo.id,
          number: 3,
          title: "Lost",
        }),
      );
    });
  });

  it("refuses to delete a column that still holds cards", async () => {
    await inRollback(async (tx) => {
      const { todo } = await seedBoard(tx);
      await expectViolation(tx, "cards_column_fk", (savepoint) =>
        savepoint.delete(boardColumns).where(eq(boardColumns.id, todo.id)),
      );
    });
  });

  it("drops a card's dependencies when the card is deleted", async () => {
    await inRollback(async (tx) => {
      const { scope, first, second } = await seedBoard(tx);
      await tx
        .insert(dependencies)
        .values({ ...scope, prerequisiteId: first.id, dependentId: second.id });
      await tx.delete(cards).where(eq(cards.id, first.id));

      const remaining = await tx
        .select()
        .from(dependencies)
        .where(eq(dependencies.boardId, scope.boardId));
      expect(remaining).toEqual([]);
    });
  });

  it("deletes everything on a board with the board", async () => {
    await inRollback(async (tx) => {
      const { scope, first, second } = await seedBoard(tx);
      await tx
        .insert(dependencies)
        .values({ ...scope, prerequisiteId: first.id, dependentId: second.id });
      await tx.delete(boards).where(eq(boards.id, scope.boardId));

      for (const table of [boardColumns, cards, dependencies]) {
        const rows = await tx.select().from(table).where(eq(table.boardId, scope.boardId));
        expect(rows).toEqual([]);
      }
    });
  });

  /** A priority scale with two levels, the workspace's or, given `boardId`, the board's own. */
  async function seedPriorities(tx: Database, workspaceId: string, boardId?: string) {
    const [scale] = await tx
      .insert(scales)
      .values({ workspaceId, boardId, kind: "priority" })
      .returning();
    if (scale === undefined) throw new Error("Scale insert returned nothing.");
    const [low, high] = await tx
      .insert(scaleLevels)
      .values([
        { workspaceId, scaleId: scale.id, name: "Low", position: "a0" },
        { workspaceId, scaleId: scale.id, name: "High", position: "a1" },
      ])
      .returning();
    if (low === undefined || high === undefined) throw new Error("Level insert failed.");
    return { scale, low, high };
  }

  it("keeps one scale of each kind for a workspace and for each board", async () => {
    await inRollback(async (tx) => {
      const { scope } = await seedBoard(tx);
      await seedPriorities(tx, scope.workspaceId);
      await seedPriorities(tx, scope.workspaceId, scope.boardId);
      await tx.insert(scales).values({ workspaceId: scope.workspaceId, kind: "complexity" });

      await expectViolation(tx, "scales_owner_kind_unique", (savepoint) =>
        savepoint.insert(scales).values({ workspaceId: scope.workspaceId, kind: "priority" }),
      );
      await expectViolation(tx, "scales_owner_kind_unique", (savepoint) =>
        savepoint.insert(scales).values({ ...scope, kind: "priority" }),
      );
    });
  });

  it("rejects levels whose names differ only in case", async () => {
    await inRollback(async (tx) => {
      const { scope } = await seedBoard(tx);
      const { scale } = await seedPriorities(tx, scope.workspaceId);
      await expectViolation(tx, "scale_levels_name_unique", (savepoint) =>
        savepoint.insert(scaleLevels).values({
          workspaceId: scope.workspaceId,
          scaleId: scale.id,
          name: "HIGH",
          position: "b",
        }),
      );
    });
  });

  it("rejects a card rated with another workspace's level", async () => {
    await inRollback(async (tx) => {
      const home = await seedBoard(tx, "Home");
      const away = await seedBoard(tx, "Away");
      const { high } = await seedPriorities(tx, away.workspace.id);
      await expectViolation(tx, "cards_priority_fk", (savepoint) =>
        savepoint.update(cards).set({ priorityId: high.id }).where(eq(cards.id, home.first.id)),
      );
      await expectViolation(tx, "cards_complexity_fk", (savepoint) =>
        savepoint.update(cards).set({ complexityId: high.id }).where(eq(cards.id, home.first.id)),
      );
    });
  });

  it("refuses to delete a level cards are rated with", async () => {
    await inRollback(async (tx) => {
      const { scope, first } = await seedBoard(tx);
      const { high } = await seedPriorities(tx, scope.workspaceId);
      await tx.update(cards).set({ priorityId: high.id }).where(eq(cards.id, first.id));
      await expectViolation(tx, "cards_priority_fk", (savepoint) =>
        savepoint.delete(scaleLevels).where(eq(scaleLevels.id, high.id)),
      );
    });
  });

  it("deletes a board's own levels with the board, and the workspace's with the workspace", async () => {
    await inRollback(async (tx) => {
      const { scope, first, second } = await seedBoard(tx);
      const workspaceScale = await seedPriorities(tx, scope.workspaceId);
      const boardScale = await seedPriorities(tx, scope.workspaceId, scope.boardId);
      await tx.update(cards).set({ priorityId: boardScale.high.id }).where(eq(cards.id, first.id));
      await tx
        .update(cards)
        .set({ priorityId: workspaceScale.high.id })
        .where(eq(cards.id, second.id));

      await tx.delete(boards).where(eq(boards.id, scope.boardId));
      const boardLevels = await tx
        .select()
        .from(scaleLevels)
        .where(eq(scaleLevels.scaleId, boardScale.scale.id));
      expect(boardLevels).toEqual([]);

      await tx.delete(workspaces).where(eq(workspaces.id, scope.workspaceId));
      const workspaceScales = await tx
        .select()
        .from(scales)
        .where(eq(scales.workspaceId, scope.workspaceId));
      expect(workspaceScales).toEqual([]);
    });
  });

  /** A user who is the owner of the board's workspace. */
  async function seedOwner(tx: Database, workspaceId: string) {
    const [user] = await tx
      .insert(users)
      .values({ name: "Ada", email: `ada-${workspaceId}@example.com` })
      .returning();
    if (user === undefined) throw new Error("User insert returned nothing.");
    await tx.insert(workspaceMembers).values({ workspaceId, userId: user.id, role: "owner" });
    return user;
  }

  it("notes when a board or anything on it changed, and its workspace with it", async () => {
    await inRollback(async (tx) => {
      const { workspace, board, scope, todo, first, second } = await seedBoard(tx);
      const [tag] = await tx
        .insert(tags)
        .values({ workspaceId: workspace.id, name: "bug" })
        .returning();
      if (tag === undefined) throw new Error("Tag insert returned nothing.");
      const [user] = await tx
        .insert(users)
        .values({ name: "Ada", email: "ada-activity@example.com" })
        .returning();
      if (user === undefined) throw new Error("User insert returned nothing.");
      // Everything in a transaction happens at its start, when the board was made.
      const now = board.createdAt.getTime();
      let writes = 0;

      /** Which of the two times `write` moves to now, after setting both back. */
      async function moved(write: () => Promise<unknown>) {
        // A new time each round, as an update that leaves the time as it was counts as a change.
        writes += 1;
        const past = new Date(Date.UTC(2026, 0, 1, 0, 0, writes));
        await tx.update(boards).set({ lastActivityAt: past }).where(eq(boards.id, board.id));
        await tx
          .update(workspaces)
          .set({ lastActivityAt: past })
          .where(eq(workspaces.id, workspace.id));
        await write();
        const [boardRow] = await tx.select().from(boards).where(eq(boards.id, board.id));
        const [workspaceRow] = await tx
          .select()
          .from(workspaces)
          .where(eq(workspaces.id, workspace.id));
        return {
          board: boardRow?.lastActivityAt.getTime() === now,
          workspace: workspaceRow?.lastActivityAt.getTime() === now,
        };
      }
      const both = { board: true, workspace: true };
      const workspaceOnly = { board: false, workspace: true };

      expect(
        await moved(() => tx.update(cards).set({ title: "New" }).where(eq(cards.id, first.id))),
      ).toEqual(both);
      expect(
        await moved(() =>
          tx
            .insert(dependencies)
            .values({ ...scope, prerequisiteId: first.id, dependentId: second.id }),
        ),
      ).toEqual(both);
      expect(
        await moved(() =>
          tx.insert(cardTags).values({ ...scope, cardId: first.id, tagId: tag.id }),
        ),
      ).toEqual(both);
      expect(await moved(() => tx.delete(cards).where(eq(cards.id, second.id)))).toEqual(both);
      expect(
        await moved(() =>
          tx.update(boardColumns).set({ name: "Later" }).where(eq(boardColumns.id, todo.id)),
        ),
      ).toEqual(both);
      expect(
        await moved(() => tx.update(boards).set({ name: "New" }).where(eq(boards.id, board.id))),
      ).toEqual(both);
      expect(await moved(() => seedPriorities(tx, workspace.id, board.id))).toEqual(both);

      expect(await moved(() => seedPriorities(tx, workspace.id))).toEqual(workspaceOnly);
      expect(
        await moved(() => tx.update(tags).set({ name: "defect" }).where(eq(tags.id, tag.id))),
      ).toEqual(workspaceOnly);
      expect(
        await moved(() =>
          tx
            .insert(workspaceMembers)
            .values({ workspaceId: workspace.id, userId: user.id, role: "member" }),
        ),
      ).toEqual(workspaceOnly);
      expect(
        await moved(() =>
          tx.update(workspaces).set({ name: "New" }).where(eq(workspaces.id, workspace.id)),
        ),
      ).toEqual(workspaceOnly);
      expect(await moved(() => tx.delete(boards).where(eq(boards.id, board.id)))).toEqual(
        workspaceOnly,
      );
    });
  });

  it("never moves a board's last activity back", async () => {
    await inRollback(async (tx) => {
      const { board, first } = await seedBoard(tx);
      const later = new Date(board.createdAt.getTime() + 60_000);
      await tx.update(boards).set({ lastActivityAt: later }).where(eq(boards.id, board.id));

      await tx.update(cards).set({ title: "New" }).where(eq(cards.id, first.id));
      await tx.update(boards).set({ name: "New" }).where(eq(boards.id, board.id));

      const [row] = await tx.select().from(boards).where(eq(boards.id, board.id));
      expect(row?.lastActivityAt).toEqual(later);
    });
  });

  it("rejects a second membership of the same user in one workspace", async () => {
    await inRollback(async (tx) => {
      const { workspace } = await seedBoard(tx);
      const user = await seedOwner(tx, workspace.id);
      await expectViolation(tx, "workspace_members_workspace_user_unique", (savepoint) =>
        savepoint
          .insert(workspaceMembers)
          .values({ workspaceId: workspace.id, userId: user.id, role: "member" }),
      );
    });
  });

  it("deletes memberships with the workspace and with the user", async () => {
    await inRollback(async (tx) => {
      const home = await seedBoard(tx, "Home");
      const away = await seedBoard(tx, "Away");
      const homeOwner = await seedOwner(tx, home.workspace.id);
      const awayOwner = await seedOwner(tx, away.workspace.id);

      await tx.delete(workspaces).where(eq(workspaces.id, home.workspace.id));
      await tx.delete(users).where(eq(users.id, awayOwner.id));

      const remaining = await tx
        .select()
        .from(workspaceMembers)
        .where(inArray(workspaceMembers.userId, [homeOwner.id, awayOwner.id]));
      expect(remaining).toEqual([]);
      expect(await tx.select().from(boards).where(eq(boards.id, home.board.id))).toEqual([]);
    });
  });

  it("forgets a person's card places with the card and when they leave its workspace", async () => {
    await inRollback(async (tx) => {
      const { scope, first, second } = await seedBoard(tx);
      const owner = await seedOwner(tx, scope.workspaceId);
      const place = { ...scope, userId: owner.id, position: "a0" };
      await tx.insert(cardPlaces).values([
        { ...place, cardId: first.id },
        { ...place, cardId: second.id, treeX: 0, treeY: 40 },
      ]);
      const placed = () =>
        tx
          .select({ cardId: cardPlaces.cardId })
          .from(cardPlaces)
          .where(eq(cardPlaces.userId, owner.id));

      await tx.delete(cards).where(eq(cards.id, first.id));
      expect(await placed()).toEqual([{ cardId: second.id }]);
      await tx.delete(workspaceMembers).where(eq(workspaceMembers.userId, owner.id));
      expect(await placed()).toEqual([]);
    });
  });

  it("rejects places of cards on another board, or by people outside the workspace", async () => {
    await inRollback(async (tx) => {
      const home = await seedBoard(tx, "Home");
      const away = await seedBoard(tx, "Away");
      const owner = await seedOwner(tx, home.workspace.id);
      await expectViolation(tx, "card_places_card_fk", (savepoint) =>
        savepoint
          .insert(cardPlaces)
          .values({ ...home.scope, userId: owner.id, cardId: away.first.id, position: "a0" }),
      );
      const stranger = await seedOwner(tx, away.workspace.id);
      await expectViolation(tx, "card_places_member_fk", (savepoint) =>
        savepoint
          .insert(cardPlaces)
          .values({ ...home.scope, userId: stranger.id, cardId: home.first.id, position: "a0" }),
      );
    });
  });

  /** An agent user, a member of the workspace, with one token. */
  async function seedAgent(tx: Database, workspaceId: string) {
    const [user] = await tx
      .insert(users)
      .values({ name: "Robot", email: `robot-${workspaceId}@example.invalid` })
      .returning();
    if (user === undefined) throw new Error("User insert returned nothing.");
    await tx.insert(workspaceMembers).values({ workspaceId, userId: user.id, role: "member" });
    await tx.insert(agents).values({ userId: user.id, workspaceId });
    const [token] = await tx
      .insert(apiTokens)
      .values({ workspaceId, agentId: user.id, tokenHash: `hash-${user.id}`, hint: "kb_abcde" })
      .returning();
    if (token === undefined) throw new Error("Token insert returned nothing.");
    return { user, token };
  }

  it("rejects an agent that is not a member of its workspace", async () => {
    await inRollback(async (tx) => {
      const home = await seedBoard(tx, "Home");
      const away = await seedBoard(tx, "Away");
      const owner = await seedOwner(tx, home.workspace.id);
      await expectViolation(tx, "agents_member_fk", (savepoint) =>
        savepoint.insert(agents).values({ userId: owner.id, workspaceId: away.workspace.id }),
      );
    });
  });

  it("rejects a token for an agent of another workspace", async () => {
    await inRollback(async (tx) => {
      const home = await seedBoard(tx, "Home");
      const away = await seedBoard(tx, "Away");
      const { user } = await seedAgent(tx, home.workspace.id);
      await expectViolation(tx, "api_tokens_agent_fk", (savepoint) =>
        savepoint.insert(apiTokens).values({
          workspaceId: away.workspace.id,
          agentId: user.id,
          tokenHash: "another-hash",
          hint: "kb_fghij",
        }),
      );
    });
  });

  it("deletes an agent with its membership and tokens when its user goes", async () => {
    await inRollback(async (tx) => {
      const { workspace } = await seedBoard(tx);
      const { user, token } = await seedAgent(tx, workspace.id);

      await tx.delete(users).where(eq(users.id, user.id));

      expect(await tx.select().from(agents).where(eq(agents.userId, user.id))).toEqual([]);
      expect(await tx.select().from(apiTokens).where(eq(apiTokens.id, token.id))).toEqual([]);
      expect(
        await tx.select().from(workspaceMembers).where(eq(workspaceMembers.userId, user.id)),
      ).toEqual([]);
    });
  });
});
