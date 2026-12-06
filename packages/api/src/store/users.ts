import { type Database, users } from "@kanbranch/db";
import { eq } from "drizzle-orm";

export type UserRow = typeof users.$inferSelect;

/** The user with this email, compared case-insensitively like Better Auth does. */
export async function findUserByEmail(db: Database, email: string): Promise<UserRow | undefined> {
  const [row] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
  return row;
}
