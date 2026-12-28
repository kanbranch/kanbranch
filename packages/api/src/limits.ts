import type { MiddlewareHandler } from "hono";
import { type AppEnv, principalOf } from "./principal";
import { ProblemError } from "./problem";

/**
 * How much there may be of what accounts make, so none can fill the server up. Far more than
 * people use: requests racing each other may go a little past them.
 */
export const LIMITS = {
  /** Workspaces a person owns. */
  workspaces: 100,
  /** Boards of a workspace. */
  boards: 500,
  /** Agents of a workspace. */
  agents: 200,
  /** Tokens of an agent. */
  tokens: 50,
  /** Tags of a workspace. */
  tags: 1000,
  /** Levels of a scale. */
  levels: 100,
  /** Columns of a board. */
  columns: 100,
  /** Cards of a board, which pages load whole. */
  cards: 10_000,
} as const;

export type Limited = keyof typeof LIMITS;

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
export function assertRoomFor(what: Limited, count: number): void {
  if (count >= LIMITS[what]) {
    throw new ProblemError(409, FULL_TEXT[what].replace("{}", LIMITS[what].toLocaleString("en")));
  }
}

/** Far more than the web app or a busy agent makes. */
export const REQUESTS_PER_MINUTE = 1200;
const MINUTE_MS = 60 * 1000;

/**
 * Limits how many requests each person and agent makes in a minute, answering 429 past them. Goes
 * after `authenticate`. Kept in memory, as Better Auth's limits are, so one server process counts.
 */
export function limitRequests(perMinute = REQUESTS_PER_MINUTE): MiddlewareHandler<AppEnv> {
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
