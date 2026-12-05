import { sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { drizzle, type PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/** A connection pool or a transaction: code taking a `Database` works inside either. */
export type Database = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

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
