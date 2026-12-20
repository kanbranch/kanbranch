import { type Database, preferences } from "@kanbranch/db";
import { and, asc, count, eq, isNull, type SQL } from "drizzle-orm";
import { singleRow } from "./rows";

export type PreferenceRow = typeof preferences.$inferSelect;

/** Whose a preference is: an account's own, or about one of its workspaces or boards. */
export interface PreferenceOwner {
  readonly userId: string;
  /** Null for the account's own. */
  readonly workspaceId: string | null;
  /** Null for the account's and a workspace's own. */
  readonly boardId: string | null;
}

/** Every preference of the account `userId`, by name. */
export async function listPreferences(db: Database, userId: string): Promise<PreferenceRow[]> {
  return db
    .select()
    .from(preferences)
    .where(eq(preferences.userId, userId))
    .orderBy(asc(preferences.name), asc(preferences.id));
}

/** How many preferences the account `userId` has. */
export async function countPreferences(db: Database, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(preferences)
    .where(eq(preferences.userId, userId));
  return row?.total ?? 0;
}

/** Whether `owner` has a preference named `name`. */
export async function hasPreference(
  db: Database,
  owner: PreferenceOwner,
  name: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: preferences.id })
    .from(preferences)
    .where(and(ownedBy(owner), eq(preferences.name, name)));
  return row !== undefined;
}

/** Gives `owner` the preference `name` with `value`, replacing the one it had. */
export async function setPreference(
  db: Database,
  owner: PreferenceOwner,
  name: string,
  value: string,
): Promise<PreferenceRow> {
  return singleRow(
    await db
      .insert(preferences)
      .values({ ...owner, name, value })
      .onConflictDoUpdate({
        target: [
          preferences.userId,
          preferences.workspaceId,
          preferences.boardId,
          preferences.name,
        ],
        set: { value, updatedAt: new Date() },
      })
      .returning(),
    "Setting a preference",
  );
}

function ownedBy({ userId, workspaceId, boardId }: PreferenceOwner): SQL | undefined {
  return and(
    eq(preferences.userId, userId),
    workspaceId === null
      ? isNull(preferences.workspaceId)
      : eq(preferences.workspaceId, workspaceId),
    boardId === null ? isNull(preferences.boardId) : eq(preferences.boardId, boardId),
  );
}
