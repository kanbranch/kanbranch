import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

export interface DatabaseConnection {
  readonly db: Database;
  /** Closes every pooled connection. Call once on shutdown. */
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
