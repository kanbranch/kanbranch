import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** Advisory lock key held while migrating. Any fixed number other code doesn't use. */
const MIGRATION_LOCK_KEY = 7_210_405_191;

/**
 * Applies the migrations in `migrationsFolder` that the database at `url` lacks, as
 * `pnpm db:migrate` does. Servers starting together take turns through an advisory lock.
 *
 * @param migrationsFolder The folder `drizzle-kit generate` writes, with its `meta` journal.
 * @throws The driver's or migrator's error when the database is unreachable, the folder is
 *   missing, or a migration fails. A failed migration is rolled back.
 */
export async function migrateDatabase(url: string, migrationsFolder: string): Promise<void> {
  // One connection, so the lock and the migrations share a session.
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await client`select pg_advisory_lock(${MIGRATION_LOCK_KEY})`;
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    // Ending the session releases the lock.
    await client.end();
  }
}
