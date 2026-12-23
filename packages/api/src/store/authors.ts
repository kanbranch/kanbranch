import { agents, type Database, importedAuthors, users } from "@kanbranch/db";
import { eq, type SQL, sql } from "drizzle-orm";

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

/** Whether an author is an agent, in queries that join `agents` and `importedAuthors` to them. */
export function authorIsAgent(): SQL<boolean> {
  return sql<boolean>`(${agents.userId} is not null or coalesce(${importedAuthors.isAgent}, false))`;
}
