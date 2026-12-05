import type { OpenAPIHono } from "@hono/zod-openapi";
import { createDatabase, type DatabaseConnection } from "@kanbranch/db";
import { afterAll, beforeAll } from "vitest";
import { API_PREFIX, createApp } from "./app";

// Test-only helpers. Integration tests need DATABASE_URL (see .env.example) and a migrated
// database; wrap them in `describe.skipIf(!hasTestDatabase)`.

export const hasTestDatabase = process.env.DATABASE_URL !== undefined;

export interface TestResponse<Body> {
  readonly status: number;
  readonly body: Body;
}

/** Calls the app under test. Paths are relative to `/api/v1`. */
export interface TestClient {
  get<Body = unknown>(path: string): Promise<TestResponse<Body>>;
  post<Body = unknown>(path: string, body?: unknown): Promise<TestResponse<Body>>;
  put<Body = unknown>(path: string, body?: unknown): Promise<TestResponse<Body>>;
  patch<Body = unknown>(path: string, body?: unknown): Promise<TestResponse<Body>>;
  delete<Body = unknown>(path: string): Promise<TestResponse<Body>>;
}

class Rollback extends Error {}

/**
 * Opens one pool for the test file and returns `withClient`, which runs `work` against an app
 * bound to a transaction that is always rolled back. Call it at the top of a `describe`.
 */
export function useRollbackClient(): (
  work: (client: TestClient) => Promise<void>,
) => Promise<void> {
  let connection: DatabaseConnection;

  beforeAll(() => {
    connection = createDatabase(process.env.DATABASE_URL ?? "");
  });

  afterAll(async () => {
    await connection.close();
  });

  return async (work) => {
    try {
      await connection.db.transaction(async (tx) => {
        await work(clientFor(createApp({ db: tx })));
        throw new Rollback();
      });
    } catch (error) {
      if (!(error instanceof Rollback)) {
        throw error;
      }
    }
  };
}

function clientFor(app: OpenAPIHono): TestClient {
  async function send<Body>(method: string, path: string, body?: unknown) {
    const response = await app.request(`${API_PREFIX}${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, body: (text === "" ? undefined : JSON.parse(text)) as Body };
  }

  return {
    get: (path) => send("GET", path),
    post: (path, body) => send("POST", path, body),
    put: (path, body) => send("PUT", path, body),
    patch: (path, body) => send("PATCH", path, body),
    delete: (path) => send("DELETE", path),
  };
}

export interface Ids {
  readonly id: string;
}

export interface SeededBoard {
  readonly workspaceId: string;
  readonly boardId: string;
  /** Default columns: to do, in progress, done. */
  readonly columnIds: readonly [string, string, string];
}

/** Creates a workspace and a board with its default columns. */
export async function seedBoard(client: TestClient, name = "Board"): Promise<SeededBoard> {
  const workspace = await client.post<Ids>("/workspaces", { name: `${name} workspace` });
  const board = await client.post<{ id: string; columns: Ids[] }>(
    `/workspaces/${workspace.body.id}/boards`,
    { name },
  );
  const [todo, doing, done] = board.body.columns;
  if (todo === undefined || doing === undefined || done === undefined) {
    throw new Error(`Expected three default columns, got ${JSON.stringify(board.body)}.`);
  }
  return {
    workspaceId: workspace.body.id,
    boardId: board.body.id,
    columnIds: [todo.id, doing.id, done.id],
  };
}

/** Creates cards in a column, in order, and returns their ids. */
export async function seedCards(
  client: TestClient,
  boardId: string,
  columnId: string,
  titles: readonly string[],
): Promise<string[]> {
  const ids: string[] = [];
  for (const title of titles) {
    const card = await client.post<Ids>(`/boards/${boardId}/cards`, { title, columnId });
    ids.push(card.body.id);
  }
  return ids;
}
