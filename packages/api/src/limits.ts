import type { MiddlewareHandler } from "hono";
import { type AppEnv, principalOf } from "./principal";
import { ProblemError } from "./problem";

/**
 * How much accounts may make and ask of the server, so none can fill it up or wear it out.
 * Requests racing each other may go a little past them.
 */
export interface Limits {
  /** Workspaces a person owns. */
  readonly workspaces: number;
  /** Boards of a workspace. */
  readonly boards: number;
  /** Agents of a workspace. */
  readonly agents: number;
  /** Tokens of an agent. */
  readonly tokens: number;
  /** Tags of a workspace. */
  readonly tags: number;
  /** Levels of a scale. */
  readonly levels: number;
  /** Columns of a board. */
  readonly columns: number;
  /** Cards of a board, which pages load whole. */
  readonly cards: number;
  /** Requests a person or agent makes in a minute. */
  readonly requestsPerMinute: number;
}

/** Far more than people and busy agents use. Servers may set others (`loadConfig`). */
export const DEFAULT_LIMITS: Limits = {
  workspaces: 100,
  boards: 500,
  agents: 200,
  tokens: 50,
  tags: 1000,
  levels: 100,
  columns: 100,
  cards: 10_000,
  requestsPerMinute: 1200,
};

/** What accounts make, one by one. */
export type Limited = Exclude<keyof Limits, "requestsPerMinute">;

const FULL_TEXT: Record<Limited, string> = {
  workspaces: "You own {} workspaces, the most a person may. Delete one first.",
  boards: "The workspace has {} boards, the most it may. Delete one first.",
  agents: "The workspace has {} agents, the most it may. Delete one first.",
  tokens: "The agent has {} tokens, the most it may. Revoke one first.",
  tags: "The workspace has {} tags, the most it may. Delete one first.",
  levels: "The scale has {} levels, the most it may. Delete one first.",
  columns: "The board has {} columns, the most it may. Delete one first.",
  cards: "The board has {} cards, the most it may. Delete some first, or use another board.",
};

/**
 * Call before adding one more to the `count` there are.
 *
 * @throws ProblemError 409 when there are as many as there may be.
 */
export function assertRoomFor(limits: Limits, what: Limited, count: number): void {
  const most = limits[what];
  if (count >= most) {
    throw new ProblemError(409, FULL_TEXT[what].replace("{}", most.toLocaleString("en")));
  }
}

const MINUTE_MS = 60 * 1000;

/**
 * Limits how many requests each person and agent makes in a minute, answering 429 past them. Goes
 * after `authenticate`. Kept in memory, as Better Auth's limits are, so one server process counts.
 */
export function limitRequests(perMinute: number): MiddlewareHandler<AppEnv> {
  const counts = new Map<string, number>();
  let minute = 0;

  return async (c, next) => {
    const now = Math.floor(Date.now() / MINUTE_MS);
    if (now !== minute) {
      minute = now;
      counts.clear();
    }
    const { userId } = principalOf(c);
    const count = (counts.get(userId) ?? 0) + 1;
    counts.set(userId, count);
    if (count > perMinute) {
      throw new ProblemError(
        429,
        `You made more than ${perMinute} requests in a minute. Wait a minute and try again.`,
      );
    }
    await next();
  };
}
