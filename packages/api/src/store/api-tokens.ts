import { apiTokens, type Database } from "@kanbranch/db";
import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { singleRow } from "./rows";

/** A token as its agent's managers see it: never its hash. */
export interface ApiTokenRow {
  readonly id: string;
  readonly agentId: string;
  readonly hint: string;
  readonly createdAt: Date;
  readonly lastUsedAt: Date | null;
  readonly expiresAt: Date | null;
}

const tokenColumns = {
  id: apiTokens.id,
  agentId: apiTokens.agentId,
  hint: apiTokens.hint,
  createdAt: apiTokens.createdAt,
  lastUsedAt: apiTokens.lastUsedAt,
  expiresAt: apiTokens.expiresAt,
};

export async function insertApiToken(
  db: Database,
  values: {
    workspaceId: string;
    agentId: string;
    tokenHash: string;
    hint: string;
    expiresAt: Date | null;
  },
): Promise<ApiTokenRow> {
  return singleRow(
    await db.insert(apiTokens).values(values).returning(tokenColumns),
    "API token insert",
  );
}

/** The tokens of these agents, oldest first. */
export async function listApiTokens(
  db: Database,
  agentIds: readonly string[],
): Promise<ApiTokenRow[]> {
  if (agentIds.length === 0) {
    return [];
  }
  return db
    .select(tokenColumns)
    .from(apiTokens)
    .where(inArray(apiTokens.agentId, [...agentIds]))
    .orderBy(asc(apiTokens.id));
}

/** The token with this hash, whatever its workspace: the caller has proven they hold it. */
export async function findApiTokenByHash(
  db: Database,
  tokenHash: string,
): Promise<ApiTokenRow | undefined> {
  const [row] = await db
    .select(tokenColumns)
    .from(apiTokens)
    .where(eq(apiTokens.tokenHash, tokenHash));
  return row;
}

/**
 * Records that the token was just used. Writes at most once a minute per token, so busy
 * agents don't turn every read into a write.
 */
export async function touchApiToken(db: Database, id: string): Promise<void> {
  await db
    .update(apiTokens)
    .set({ lastUsedAt: sql`now()` })
    .where(
      and(
        eq(apiTokens.id, id),
        or(
          isNull(apiTokens.lastUsedAt),
          lt(apiTokens.lastUsedAt, sql`now() - interval '1 minute'`),
        ),
      ),
    );
}

/** False if the agent has no such token. */
export async function deleteApiToken(
  db: Database,
  agentId: string,
  tokenId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.agentId, agentId)))
    .returning({ id: apiTokens.id });
  return deleted.length > 0;
}
