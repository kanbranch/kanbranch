import { eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import {
  BOARD_CHANGES_CHANNEL,
  createDatabase,
  MEMBERSHIP_CHANGES_CHANNEL,
  WORKSPACE_CHANGES_CHANNEL,
} from "./client";
import {
  boardColumns,
  boards,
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

// Postgres only sends notifications on commit, so unlike the other database tests these commit
// their writes, and delete what they made afterwards. They sit in one file, which runs its tests
// one at a time, so none hears another's notifications.

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(databaseUrl === undefined)("board change notifications", () => {
  it("name the changed board once per transaction, for every table on a board", async () => {
    const connection = createDatabase(databaseUrl ?? "");
    const { db } = connection;
    const notified: string[] = [];
    const listening = await connection.listen(
      BOARD_CHANGES_CHANNEL,
      (payload) => notified.push(payload),
      () => {},
    );
    let workspaceId: string | undefined;
    try {
      const { boardId, columnId } = await db.transaction(async (tx) => {
        const [workspace] = await tx.insert(workspaces).values({ name: "Notify" }).returning();
        if (workspace === undefined) throw new Error("Workspace insert returned nothing.");
        workspaceId = workspace.id;
        const [board] = await tx
          .insert(boards)
          .values({ workspaceId: workspace.id, name: "Notify" })
          .returning();
        if (board === undefined) throw new Error("Board insert returned nothing.");
        const [column] = await tx
          .insert(boardColumns)
          .values({
            workspaceId: workspace.id,
            boardId: board.id,
            name: "To do",
            category: "not_started",
            position: "a0",
          })
          .returning();
        if (column === undefined) throw new Error("Column insert returned nothing.");
        return { boardId: board.id, columnId: column.id };
      });
      const scope = { workspaceId: workspaceId ?? "", boardId, columnId };
      const [first, second] = await db
        .insert(cards)
        .values([
          { ...scope, number: 1, title: "First", position: "a0" },
          { ...scope, number: 2, title: "Second", position: "a1" },
        ])
        .returning();
      if (first === undefined || second === undefined) throw new Error("Card insert failed.");
      await db.insert(dependencies).values({
        workspaceId: scope.workspaceId,
        boardId,
        prerequisiteId: first.id,
        dependentId: second.id,
      });
      await db.update(boards).set({ name: "Renamed" }).where(eq(boards.id, boardId));
      await db.delete(workspaces).where(eq(workspaces.id, scope.workspaceId));
      workspaceId = undefined;
      // Notifications arrive in commit order, so once this one is in, all of the above are.
      await db.execute(sql`select pg_notify(${BOARD_CHANGES_CHANNEL}, 'done')`);

      await vi.waitFor(() => expect(notified).toContain("done"));
      // Board created with a column, two cards, a dependency, a rename, the cascading delete.
      expect(notified.filter((payload) => payload === boardId)).toHaveLength(5);
    } finally {
      if (workspaceId !== undefined) {
        await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
      }
      await listening.unlisten();
      await connection.close();
    }
  });

  it("name the boards rating cards on a scale when its levels change", async () => {
    const connection = createDatabase(databaseUrl ?? "");
    const { db } = connection;
    const notified: string[] = [];
    const listening = await connection.listen(
      BOARD_CHANGES_CHANNEL,
      (payload) => notified.push(payload),
      () => {},
    );
    let workspaceId: string | undefined;
    try {
      const setUp = await db.transaction(async (tx) => {
        const [workspace] = await tx.insert(workspaces).values({ name: "Scales" }).returning();
        if (workspace === undefined) throw new Error("Workspace insert returned nothing.");
        workspaceId = workspace.id;
        const boardRows = await tx
          .insert(boards)
          .values([
            { workspaceId: workspace.id, name: "Shared levels" },
            { workspaceId: workspace.id, name: "Own levels" },
          ])
          .returning();
        const [shared, own] = boardRows;
        if (shared === undefined || own === undefined) throw new Error("Board insert failed.");
        const scaleRows = await tx
          .insert(scales)
          .values([
            { workspaceId: workspace.id, kind: "priority" },
            { workspaceId: workspace.id, boardId: own.id, kind: "priority" },
          ])
          .returning();
        const levelRows = await tx
          .insert(scaleLevels)
          .values(
            scaleRows.map((scale) => ({
              workspaceId: workspace.id,
              scaleId: scale.id,
              name: "High",
              position: "a0",
            })),
          )
          .returning();
        const [workspaceLevel, boardLevel] = levelRows;
        if (workspaceLevel === undefined || boardLevel === undefined) {
          throw new Error("Level insert failed.");
        }
        return { shared: shared.id, own: own.id, workspaceLevel, boardLevel };
      });
      await db.execute(sql`select pg_notify(${BOARD_CHANGES_CHANNEL}, 'set up')`);
      await vi.waitFor(() => expect(notified).toContain("set up"));
      notified.length = 0;

      await db
        .update(scaleLevels)
        .set({ name: "Urgent" })
        .where(eq(scaleLevels.id, setUp.workspaceLevel.id));
      await db
        .update(scaleLevels)
        .set({ name: "Urgent" })
        .where(eq(scaleLevels.id, setUp.boardLevel.id));
      await db.execute(sql`select pg_notify(${BOARD_CHANGES_CHANNEL}, 'done')`);

      await vi.waitFor(() => expect(notified).toContain("done"));
      expect(notified).toEqual([setUp.shared, setUp.own, "done"]);
    } finally {
      if (workspaceId !== undefined) {
        await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
      }
      await listening.unlisten();
      await connection.close();
    }
  });

  it("name a card's board when its tags change, and every board when a tag does", async () => {
    const connection = createDatabase(databaseUrl ?? "");
    const { db } = connection;
    const notified: string[] = [];
    const listening = await connection.listen(
      BOARD_CHANGES_CHANNEL,
      (payload) => notified.push(payload),
      () => {},
    );
    let workspaceId: string | undefined;
    try {
      const setUp = await db.transaction(async (tx) => {
        const [workspace] = await tx.insert(workspaces).values({ name: "Tags" }).returning();
        if (workspace === undefined) throw new Error("Workspace insert returned nothing.");
        workspaceId = workspace.id;
        const [tagged, other] = await tx
          .insert(boards)
          .values([
            { workspaceId: workspace.id, name: "Tagged" },
            { workspaceId: workspace.id, name: "Other" },
          ])
          .returning();
        if (tagged === undefined || other === undefined) throw new Error("Board insert failed.");
        const [column] = await tx
          .insert(boardColumns)
          .values({
            workspaceId: workspace.id,
            boardId: tagged.id,
            name: "To do",
            category: "not_started",
            position: "a0",
          })
          .returning();
        if (column === undefined) throw new Error("Column insert returned nothing.");
        const [card] = await tx
          .insert(cards)
          .values({
            workspaceId: workspace.id,
            boardId: tagged.id,
            columnId: column.id,
            number: 1,
            title: "Tagged",
            position: "a0",
          })
          .returning();
        const [tag] = await tx
          .insert(tags)
          .values({ workspaceId: workspace.id, name: "bug" })
          .returning();
        if (card === undefined || tag === undefined) throw new Error("Insert failed.");
        return { tagged: tagged.id, other: other.id, card, tag };
      });
      await db.execute(sql`select pg_notify(${BOARD_CHANGES_CHANNEL}, 'set up')`);
      await vi.waitFor(() => expect(notified).toContain("set up"));
      notified.length = 0;

      await db.insert(cardTags).values({
        workspaceId: setUp.card.workspaceId,
        boardId: setUp.tagged,
        cardId: setUp.card.id,
        tagId: setUp.tag.id,
      });
      await db.execute(sql`select pg_notify(${BOARD_CHANGES_CHANNEL}, 'tagged')`);
      await vi.waitFor(() => expect(notified).toContain("tagged"));
      expect(notified).toEqual([setUp.tagged, "tagged"]);
      notified.length = 0;

      await db.update(tags).set({ color: "red" }).where(eq(tags.id, setUp.tag.id));
      await db.execute(sql`select pg_notify(${BOARD_CHANGES_CHANNEL}, 'done')`);
      await vi.waitFor(() => expect(notified).toContain("done"));
      expect(notified.toSorted()).toEqual(["done", setUp.tagged, setUp.other].toSorted());
    } finally {
      if (workspaceId !== undefined) {
        await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
      }
      await listening.unlisten();
      await connection.close();
    }
  });
});

describe.skipIf(databaseUrl === undefined)("workspace change notifications", () => {
  it("name the workspace once per transaction, and members who join or leave", async () => {
    const connection = createDatabase(databaseUrl ?? "");
    const { db } = connection;
    const notified: string[] = [];
    const listenings = await Promise.all(
      [WORKSPACE_CHANGES_CHANNEL, MEMBERSHIP_CHANGES_CHANNEL].map((channel) =>
        connection.listen(
          channel,
          (payload) => notified.push(`${channel} ${payload}`),
          () => {},
        ),
      ),
    );
    /**
     * Waits until every notification sent before it arrived, then hands over those about the
     * test's own workspace and user, as other tests commit too.
     */
    async function heard(): Promise<string[]> {
      const mark = crypto.randomUUID();
      await db.execute(sql`select pg_notify(${WORKSPACE_CHANGES_CHANNEL}, ${mark})`);
      await vi.waitFor(() => expect(notified).toContain(`${WORKSPACE_CHANGES_CHANNEL} ${mark}`));
      return notified
        .splice(0)
        .filter((entry) =>
          [workspaceId, userId].some((id) => id !== undefined && entry.endsWith(` ${id}`)),
        );
    }
    let workspaceId: string | undefined;
    let userId: string | undefined;
    try {
      const setUp = await db.transaction(async (tx) => {
        const [workspace] = await tx.insert(workspaces).values({ name: "Notify" }).returning();
        const [user] = await tx
          .insert(users)
          .values({ name: "Ada", email: `workspace-changes-${crypto.randomUUID()}@example.com` })
          .returning();
        if (workspace === undefined || user === undefined) throw new Error("Insert failed.");
        workspaceId = workspace.id;
        userId = user.id;
        await tx
          .insert(workspaceMembers)
          .values({ workspaceId: workspace.id, userId: user.id, role: "member" });
        const [board] = await tx
          .insert(boards)
          .values({ workspaceId: workspace.id, name: "Notify" })
          .returning();
        if (board === undefined) throw new Error("Board insert returned nothing.");
        const [column] = await tx
          .insert(boardColumns)
          .values({
            workspaceId: workspace.id,
            boardId: board.id,
            name: "To do",
            category: "not_started",
            position: "a0",
          })
          .returning();
        if (column === undefined) throw new Error("Column insert returned nothing.");
        return { workspaceId: workspace.id, userId: user.id, boardId: board.id, column };
      });
      const changed = `${WORKSPACE_CHANGES_CHANNEL} ${setUp.workspaceId}`;
      const membership = `${MEMBERSHIP_CHANGES_CHANNEL} ${setUp.userId}`;
      expect((await heard()).toSorted()).toEqual([changed, membership].toSorted());

      await db.insert(cards).values({
        workspaceId: setUp.workspaceId,
        boardId: setUp.boardId,
        columnId: setUp.column.id,
        number: 1,
        title: "First",
        position: "a0",
      });
      expect(await heard()).toEqual([changed]);

      await db.update(users).set({ name: "Ada L." }).where(eq(users.id, setUp.userId));
      expect(await heard()).toEqual([changed]);

      await db.delete(workspaceMembers).where(eq(workspaceMembers.userId, setUp.userId));
      expect((await heard()).toSorted()).toEqual([changed, membership].toSorted());
    } finally {
      if (workspaceId !== undefined) {
        await db.delete(workspaces).where(eq(workspaces.id, workspaceId));
      }
      if (userId !== undefined) {
        await db.delete(users).where(eq(users.id, userId));
      }
      await Promise.all(listenings.map((listening) => listening.unlisten()));
      await connection.close();
    }
  });
});
