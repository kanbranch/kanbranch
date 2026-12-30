import { randomUUID } from "node:crypto";
import type { AgentRole, WorkspaceRole } from "@kanbranch/core";
import { createDatabase, type Database, type DatabaseConnection, users } from "@kanbranch/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, type Mock, vi } from "vitest";
import { createApp } from "./app";
import type { AuthSettings } from "./auth";
import {
  type InProcessClient,
  inProcessClient,
  type SignedInClient,
  signUp,
} from "./in-process-client";
import type { Limits } from "./limits";
import { LiveEvents } from "./live-events";
import type { LogFields, LogLevel } from "./log";
import type { Mail } from "./mail";
import type { StreamLimits } from "./routes/events";

// Test-only helpers. Integration tests need DATABASE_URL (see .env.example) and a migrated
// database; wrap them in `describe.skipIf(!hasTestDatabase)`.

export const hasTestDatabase = process.env.DATABASE_URL !== undefined;

export const TEST_AUTH: AuthSettings = {
  secret: "test-only-secret-".repeat(2),
  publicUrl: "http://127.0.0.1:5173",
  // As cheap as it gets, since nearly every test signs people up.
  passwordScrypt: { N: 2, r: 1, p: 1 },
};

/** A logger that keeps what it is told, for tests to check. */
export type FakeLog = {
  readonly [Level in LogLevel]: Mock<(message: string, fields?: LogFields) => void>;
};

export function fakeLog(): FakeLog {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

/** The password of every user `useRollbackClient` signs up. */
export const TEST_PASSWORD = "correct horse battery staple";

/** For tests that make dozens of requests, on a machine that is busy with others. */
const DATABASE_TEST_TIMEOUT_MS = 20_000;

/**
 * An email address no other test uses. Tests run at once, each in a transaction that stays open
 * until it ends, and Postgres makes a second sign-up with the same address wait for the first
 * one's transaction, so sharing addresses would run the test files one after another.
 */
export function testEmail(name: string): string {
  return `${name.toLowerCase()}-${randomUUID()}@example.com`;
}

class Rollback extends Error {}

/** A signed-up test user, acting through their own client. */
export interface TestUser extends SignedInClient {
  readonly email: string;
}

/** What a test gets besides its signed-in client. */
export interface TestSession {
  /** The transaction the app runs in. */
  readonly db: Database;
  /**
   * What the app's event streams pass on. Nothing commits in a test, so Postgres never
   * notifies: publish to it to stand in for a change.
   */
  readonly events: LiveEvents;
  /** The emails the app sent, oldest first. */
  readonly mails: readonly Mail[];
  /** A client without a session. */
  readonly anonymous: InProcessClient;
  /** Sends a raw request to the app, for protocols the clients don't speak, such as MCP. */
  fetch(request: Request): Promise<Response>;
  /**
   * Signs up another user and returns a client acting as them. Their email counts as confirmed
   * unless `emailVerified` is false.
   */
  signUp(name: string, options?: { emailVerified?: boolean }): Promise<TestUser>;
  /** A client sending this API token. */
  withToken(secret: string): InProcessClient;
}

/**
 * Opens one pool for the test file and returns `withClient`, which runs `work` against an app
 * bound to a transaction that is always rolled back. `work` gets a client signed in as a new
 * user, Ada. Call it at the top of a `describe`.
 *
 * @param streamLimits Replaces the app's event stream limits, e.g. to see them end quickly.
 * @param limits Replaces how much accounts may make and ask, e.g. to reach the most quickly.
 */
export function useRollbackClient(
  streamLimits?: StreamLimits,
  limits?: Limits,
): (work: (client: TestUser, session: TestSession) => Promise<void>) => Promise<void> {
  let connection: DatabaseConnection;
  vi.setConfig({ testTimeout: DATABASE_TEST_TIMEOUT_MS });

  beforeAll(() => {
    connection = createDatabase(process.env.DATABASE_URL ?? "");
  });

  afterAll(async () => {
    await connection.close();
  });

  return async (work) => {
    try {
      await connection.db.transaction(async (tx) => {
        const events = new LiveEvents();
        const mails: Mail[] = [];
        const mailer = { send: async (mail: Mail) => void mails.push(mail) };
        const app = createApp({ db: tx, auth: TEST_AUTH, events, streamLimits, limits, mailer });
        const session: TestSession = {
          db: tx,
          events,
          mails,
          anonymous: inProcessClient(app),
          fetch: async (request) => app.request(request),
          signUp: async (name, { emailVerified = true } = {}) => {
            const email = testEmail(name);
            const client = await signUp(app, { name, email, password: TEST_PASSWORD });
            await tx.update(users).set({ emailVerified }).where(eq(users.id, client.userId));
            return { ...client, email };
          },
          withToken: (secret) => inProcessClient(app, { token: secret }),
        };
        await work(await session.signUp("Ada"), session);
        throw new Rollback();
      });
    } catch (error) {
      if (!(error instanceof Rollback)) {
        throw error;
      }
    }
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
export async function seedBoard(client: InProcessClient, name = "Board"): Promise<SeededBoard> {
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

/** Adds a user to a workspace through the API, as `by`, who must be allowed to. */
export async function addMember(
  by: InProcessClient,
  workspaceId: string,
  member: { readonly email: string },
  role: WorkspaceRole,
): Promise<void> {
  const response = await by.post(`/workspaces/${workspaceId}/members`, {
    email: member.email,
    role,
  });
  if (response.status !== 201) {
    throw new Error(
      `Adding ${member.email} answered ${response.status}: ${JSON.stringify(response.body)}`,
    );
  }
}

/** An agent made through the API, with its first token. */
export interface TestAgent {
  readonly agentId: string;
  readonly tokenId: string;
  readonly secret: string;
}

/** Creates an agent in a workspace through the API, as `by`, who must be allowed to. */
export async function addAgent(
  by: InProcessClient,
  workspaceId: string,
  role: AgentRole,
  name = "Robot",
): Promise<TestAgent> {
  const response = await by.post<{ agent: Ids; token: Ids & { secret: string } }>(
    `/workspaces/${workspaceId}/agents`,
    { name, role },
  );
  if (response.status !== 201) {
    throw new Error(
      `Creating agent ${name} answered ${response.status}: ${JSON.stringify(response.body)}`,
    );
  }
  const { agent, token } = response.body;
  return { agentId: agent.id, tokenId: token.id, secret: token.secret };
}

/** Creates cards in a column, in order, and returns their ids. */
export async function seedCards(
  client: InProcessClient,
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
