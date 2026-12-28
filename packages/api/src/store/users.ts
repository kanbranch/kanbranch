import { agents, type Database, importedAuthors, users } from "@kanbranch/db";
import { and, eq, isNull } from "drizzle-orm";
import { isPerson } from "./agents";
import { selectAuthors } from "./authors";

export type UserRow = typeof users.$inferSelect;

/**
 * The person with this email, compared case-insensitively like Better Auth does. Agents have
 * emails too, but belong to one workspace and are never found here.
 */
export async function findPersonByEmail(db: Database, email: string): Promise<UserRow | undefined> {
  const [row] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email.toLowerCase()), isPerson(db, users.id)));
  return row;
}

export async function findUser(db: Database, id: string): Promise<UserRow | undefined> {
  const [row] = await db.select().from(users).where(eq(users.id, id));
  return row;
}

/** Whether anyone has an account: agents and the authors of imports don't count. */
export async function hasPeople(db: Database): Promise<boolean> {
  const rows = await selectAuthors(db)
    .where(and(isNull(agents.userId), isNull(importedAuthors.userId)))
    .limit(1);
  return rows.length > 0;
}
