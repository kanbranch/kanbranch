import { agents, type Database, importedAuthors, users } from "@kanbranch/db";
import { eq, inArray, type SQL, sql } from "drizzle-orm";

/** Someone who added or changed something: a person, an agent, or a name an import brought. */
export interface AuthorRow {
  readonly id: string;
  readonly name: string;
  readonly isAgent: boolean;
}

/** Users as authors, whatever became of them since, for queries to narrow with `where`. */
export function selectAuthors(db: Database) {
  return db
    .select({ id: users.id, name: users.name, isAgent: authorIsAgent() })
    .from(users)
    .leftJoin(agents, eq(agents.userId, users.id))
    .leftJoin(importedAuthors, eq(importedAuthors.userId, users.id));
}

/** The users with these ids as authors, by id. */
export async function findAuthors(
  db: Database,
  ids: Iterable<string>,
): Promise<ReadonlyMap<string, AuthorRow>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) {
    return new Map();
  }
  const authors = await selectAuthors(db).where(inArray(users.id, wanted));
  return new Map(authors.map((author) => [author.id, author]));
}

/** Whether an author is an agent, in queries that join `agents` and `importedAuthors` to them. */
export function authorIsAgent(): SQL<boolean> {
  return sql<boolean>`(${agents.userId} is not null or coalesce(${importedAuthors.isAgent}, false))`;
}
