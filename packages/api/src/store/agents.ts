import { randomUUID } from "node:crypto";
import type { AgentRole, WorkspaceRole } from "@kanbranch/core";
import { agents, type Database, importedAuthors, users, workspaceMembers } from "@kanbranch/db";
import { and, asc, eq, exists, notExists, or, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { selectAuthors } from "./authors";
import { singleRow } from "./rows";
import { inWorkspacesOf } from "./workspaces";

/** An agent with the name and role its workspace sees. Its id is its user id. */
export interface AgentRow {
  readonly id: string;
  readonly workspaceId: string;
  readonly name: string;
  readonly role: WorkspaceRole;
  /** Null once their account is gone. */
  readonly createdBy: string | null;
  readonly createdAt: Date;
}

const agentColumns = {
  id: agents.userId,
  workspaceId: agents.workspaceId,
  name: users.name,
  role: workspaceMembers.role,
  createdBy: agents.createdBy,
  createdAt: agents.createdAt,
};

function selectAgents(db: Database) {
  return db
    .select(agentColumns)
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.userId, agents.userId),
        eq(workspaceMembers.workspaceId, agents.workspaceId),
      ),
    );
}

function agentWithUserId(db: Database, userId: PgColumn) {
  return db.select({ id: agents.userId }).from(agents).where(eq(agents.userId, userId));
}

/** Condition: the user in `userId` is an agent. */
export function isAgent(db: Database, userId: PgColumn): SQL {
  return exists(agentWithUserId(db, userId));
}

/** Condition for queries about people: the user in `userId` is not an agent. */
export function isPerson(db: Database, userId: PgColumn): SQL {
  return notExists(agentWithUserId(db, userId));
}

/** Whether nobody may ever sign in as the user `userId`: an agent, or an author of an import. */
export async function isUserWithoutSignIn(db: Database, userId: string): Promise<boolean> {
  const rows = await selectAuthors(db).where(
    or(eq(agents.userId, userId), eq(importedAuthors.userId, userId)),
  );
  return rows.length > 0;
}

/**
 * Creates an agent: a user without any way to sign in, and a member of the workspace. Better
 * Auth requires an email, so it gets a unique made-up one on a reserved domain.
 */
export async function insertAgent(
  db: Database,
  values: { workspaceId: string; name: string; role: AgentRole; createdBy: string },
): Promise<AgentRow> {
  return db.transaction(async (tx) => {
    const user = singleRow(
      await tx
        .insert(users)
        .values({ name: values.name, email: `agent.${randomUUID()}@kanbranch.invalid` })
        .returning({ id: users.id, name: users.name }),
      "Agent user insert",
    );
    const member = singleRow(
      await tx
        .insert(workspaceMembers)
        .values({ workspaceId: values.workspaceId, userId: user.id, role: values.role })
        .returning({ role: workspaceMembers.role }),
      "Agent membership insert",
    );
    const agent = singleRow(
      await tx
        .insert(agents)
        .values({ userId: user.id, workspaceId: values.workspaceId, createdBy: values.createdBy })
        .returning(),
      "Agent insert",
    );
    return {
      id: user.id,
      workspaceId: agent.workspaceId,
      name: user.name,
      role: member.role,
      createdBy: agent.createdBy,
      createdAt: agent.createdAt,
    };
  });
}

/** The workspace's agents, oldest first. */
export async function listAgents(db: Database, workspaceId: string): Promise<AgentRow[]> {
  return selectAgents(db).where(eq(agents.workspaceId, workspaceId)).orderBy(asc(agents.userId));
}

/** The agent, if it belongs to a workspace `userId` is a member of. */
export async function findAgent(
  db: Database,
  id: string,
  userId: string,
): Promise<AgentRow | undefined> {
  const [row] = await selectAgents(db).where(
    and(eq(agents.userId, id), inWorkspacesOf(db, agents.workspaceId, userId)),
  );
  return row;
}

/** Renames the agent or changes its role. Does nothing to users that are not agents. */
export async function updateAgent(
  db: Database,
  id: string,
  changes: { name?: string | undefined; role?: AgentRole | undefined },
): Promise<void> {
  if (changes.name !== undefined) {
    await db
      .update(users)
      .set({ name: changes.name })
      .where(and(eq(users.id, id), isAgent(db, users.id)));
  }
  if (changes.role !== undefined) {
    await db
      .update(workspaceMembers)
      .set({ role: changes.role })
      .where(and(eq(workspaceMembers.userId, id), isAgent(db, workspaceMembers.userId)));
  }
}

/**
 * Deletes the agent's user, which takes its membership and tokens with it. False if `id` is
 * not an agent.
 */
export async function deleteAgent(db: Database, id: string): Promise<boolean> {
  const deleted = await db
    .delete(users)
    .where(and(eq(users.id, id), isAgent(db, users.id)))
    .returning({ id: users.id });
  return deleted.length > 0;
}
