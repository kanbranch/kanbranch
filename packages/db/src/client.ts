import { sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { drizzle, type PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/** A connection pool or a transaction: code taking a `Database` works inside either. */
export type Database = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

/** Channel the board triggers notify on commit, with the changed board's id as payload. */
export const BOARD_CHANGES_CHANNEL = "board_changes";

/**
 * Channel the workspace triggers notify on commit, with the workspace's id as payload, when it
 * or what its pages show changes: members, agents, boards with their columns and cards, tags
 * and levels (migration 0020).
 */
export const WORKSPACE_CHANGES_CHANNEL = "workspace_changes";

/** Channel notified with a user's id when they join or leave a workspace. */
export const MEMBERSHIP_CHANGES_CHANNEL = "membership_changes";

/** A channel being listened to. */
export interface Listening {
  /** Stops listening. */
  unlisten(): Promise<void>;
}

export interface DatabaseConnection {
  readonly db: Database;
  /**
   * Listens on a Postgres notification channel over a dedicated connection, which reconnects
   * by itself. Notifications sent while it was disconnected are lost, so `onReconnect` runs
   * each time it listens again.
   *
   * @throws The driver's error when the first connection fails.
   */
  listen(
    channel: string,
    onNotify: (payload: string) => void,
    onReconnect: () => void,
  ): Promise<Listening>;
  /** Closes every connection, listening ones included. Call once on shutdown. */
  close(): Promise<void>;
}

/**
 * Opens a connection pool to the Postgres database at `url`.
 *
 * Connections open lazily, so a bad URL or an unreachable server fails on the first query,
 * not here.
 */
export function createDatabase(url: string): DatabaseConnection {
  const client = postgres(url);
  return {
    db: drizzle(client, { schema }),
    listen: async (channel, onNotify, onReconnect) => {
      let listenedBefore = false;
      const { unlisten } = await client.listen(channel, onNotify, () => {
        if (listenedBefore) {
          onReconnect();
        }
        listenedBefore = true;
      });
      return { unlisten };
    },
    close: () => client.end(),
  };
}

/**
 * Runs a trivial query to prove the database answers.
 *
 * @throws The driver's error when the database is unreachable or refuses the connection.
 */
export async function pingDatabase(db: Database): Promise<void> {
  await db.execute(sql`select 1`);
}

/**
 * Name of the constraint a failed query violated, or `undefined` for any other error.
 *
 * Constraint names are set explicitly in the schema, so callers can turn specific violations
 * into specific responses.
 */
export function violatedConstraint(error: unknown): string | undefined {
  const driverError = error instanceof Error && error.cause !== undefined ? error.cause : error;
  if (
    typeof driverError === "object" &&
    driverError !== null &&
    "constraint_name" in driverError &&
    typeof driverError.constraint_name === "string"
  ) {
    return driverError.constraint_name;
  }
  return undefined;
}
