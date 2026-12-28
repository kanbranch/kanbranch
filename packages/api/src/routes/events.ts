import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import type { Context } from "hono";
import { type SSEStreamingApi, streamSSE } from "hono/streaming";
import type { LiveEvents } from "../live-events";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, notFound, ProblemError, problemContent } from "../problem";
import { findBoard } from "../store/boards";
import { listWorkspaces } from "../store/workspaces";

/** How long a stream lives, and how often it shows it is alive. */
export interface StreamLimits {
  /**
   * Interval between `ping` events. They keep proxies from closing quiet streams, and let
   * clients tell a quiet stream from a dead one, which some proxies leave open.
   */
  readonly heartbeatMs: number;
  /** Age at which a stream ends. The client reconnects, which checks its access again. */
  readonly maxDurationMs: number;
  /** How many a person or agent may have open at once. */
  readonly maxPerAccount: number;
}

export const DEFAULT_STREAM_LIMITS: StreamLimits = {
  heartbeatMs: 15_000,
  maxDurationMs: 5 * 60_000,
  maxPerAccount: 50,
};

/** How long browsers wait before reconnecting a stream that ended. */
const RECONNECT_DELAY_MS = 2_000;

const STREAM_LIFE = [
  `A \`ping\` event every ${DEFAULT_STREAM_LIMITS.heartbeatMs / 1_000} seconds keeps the stream alive. A client that hears nothing for longer should treat the stream as dead and reconnect.`,
  `The stream ends after ${DEFAULT_STREAM_LIMITS.maxDurationMs / 60_000} minutes or when the server shuts down. Browsers' \`EventSource\` reconnects by itself. After any reconnection, fetch again what you show: changes made in between sent no event.`,
];

const boardEventsRoute = createRoute({
  method: "get",
  path: "/boards/{boardId}/events",
  tags: ["Boards"],
  summary: "Follow a board's changes as server-sent events",
  description: [
    'Sends a `change` event, with data `{"boardId": "..."}`, after every committed change to the board, its columns, cards or dependencies, whoever made it. Fetch the board again to see what changed.',
    ...STREAM_LIFE,
  ].join("\n\n"),
  request: { params: z.object({ boardId: z.uuid() }) },
  responses: {
    200: {
      description: "A stream of `change` and `ping` events.",
      content: { "text/event-stream": { schema: z.string() } },
    },
    404: problemContent("No such board."),
    429: problemContent(`You have ${DEFAULT_STREAM_LIMITS.maxPerAccount} streams open.`),
  },
});

const viewerEventsRoute = createRoute({
  method: "get",
  path: "/events",
  tags: ["Workspaces"],
  summary: "Follow changes to your workspaces as server-sent events",
  description: [
    'Sends a `workspace` event, with data `{"workspaceId": "..."}`, after every committed change to one of your workspaces or to what its pages show: its name and description, members, agents, boards with their columns and cards, tags and levels. Fetch what you show of it again.',
    'Given `boardId`, it also sends a `board` event, with data `{"boardId": "..."}`, after every change to that board, as `GET /boards/{boardId}/events` does, so a page showing a board needs one stream: browsers open few connections to a server over HTTP/1.1.',
    "When you join or leave a workspace, it sends a `workspaces` event and ends: fetch your workspaces again and reconnect.",
    ...STREAM_LIFE,
  ].join("\n\n"),
  request: {
    query: z.object({
      boardId: z.uuid().optional().openapi({ description: "A board to follow too." }),
    }),
  },
  responses: {
    200: {
      description: "A stream of `workspace`, `workspaces`, `board` and `ping` events.",
      content: { "text/event-stream": { schema: z.string() } },
    },
    404: problemContent("No such board."),
    429: problemContent(`You have ${DEFAULT_STREAM_LIMITS.maxPerAccount} streams open.`),
  },
});

export function eventRoutes({
  db,
  events,
  limits,
}: {
  db: Database;
  events: LiveEvents;
  limits: StreamLimits;
}): OpenAPIHono<AppEnv> {
  const open = new OpenStreams(limits.maxPerAccount);

  return createRouter()
    .openapi(boardEventsRoute, async (c) => {
      const { boardId } = c.req.valid("param");
      if ((await findBoard(db, boardId, principalOf(c).userId)) === undefined) {
        throw notFound("Board", boardId);
      }
      const data = JSON.stringify({ boardId });
      return eventStream(c, limits, open, (send, end) =>
        events.boards.watch(boardId, { changed: () => void send("change", data), closed: end }),
      );
    })
    .openapi(viewerEventsRoute, async (c) => {
      const { boardId } = c.req.valid("query");
      const { userId } = principalOf(c);
      if (boardId !== undefined && (await findBoard(db, boardId, userId)) === undefined) {
        throw notFound("Board", boardId);
      }
      const workspaceIds = (await listWorkspaces(db, userId)).map(({ id }) => id);
      return eventStream(c, limits, open, (send, end) => {
        const stops = workspaceIds.map((workspaceId) => {
          const data = JSON.stringify({ workspaceId });
          return events.workspaces.watch(workspaceId, {
            changed: () => void send("workspace", data),
            closed: end,
          });
        });
        // It follows the workspaces the viewer had when it opened, so it ends when they change.
        stops.push(
          events.members.watch(userId, {
            changed: () => void send("workspaces", "{}").finally(end),
            closed: end,
          }),
        );
        if (boardId !== undefined) {
          const data = JSON.stringify({ boardId });
          stops.push(
            events.boards.watch(boardId, { changed: () => void send("board", data), closed: end }),
          );
        }
        return () => {
          for (const stop of stops) {
            stop();
          }
        };
      });
    });
}

/**
 * Watches for changes, sending an event for each, until it calls `end`.
 *
 * @returns A function that stops watching.
 */
type Follow = (send: (event: string, data: string) => Promise<void>, end: () => void) => () => void;

/** Counts the streams each person and agent has open in this process. */
class OpenStreams {
  readonly #counts = new Map<string, number>();
  readonly #max: number;

  constructor(max: number) {
    this.#max = max;
  }

  /**
   * Counts one more of `userId`'s, and returns how to stop counting it.
   *
   * @throws ProblemError 429 when they have as many as they may.
   */
  open(userId: string): () => void {
    const count = this.#counts.get(userId) ?? 0;
    if (count >= this.#max) {
      throw new ProblemError(429, `You have ${this.#max} event streams open. Close one first.`);
    }
    this.#counts.set(userId, count + 1);
    return () => {
      const left = (this.#counts.get(userId) ?? 1) - 1;
      if (left === 0) {
        this.#counts.delete(userId);
      } else {
        this.#counts.set(userId, left);
      }
    };
  }
}

/**
 * Starts what `follow` sends as a stream of server-sent events, with a `ping` every so often,
 * until the client leaves, the stream reaches its age limit or `follow` ends it.
 *
 * @param follow Starts watching, and returns how to stop. It runs before the stream's first
 *   `await`, so no change is missed once the response exists.
 * @throws ProblemError 429 when the viewer has as many streams open as they may.
 */
function eventStream(
  c: Context<AppEnv>,
  limits: StreamLimits,
  open: OpenStreams,
  follow: Follow,
): Response {
  const close = open.open(principalOf(c).userId);
  // nginx buffers responses by default, which would hold events back.
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, (stream) => keepStreaming(stream, limits, follow).finally(close));
}

async function keepStreaming(
  stream: SSEStreamingApi,
  limits: StreamLimits,
  follow: Follow,
): Promise<void> {
  const ended = Promise.withResolvers<void>();
  const heartbeat = setInterval(
    () => void stream.writeSSE({ event: "ping", data: "" }),
    limits.heartbeatMs,
  );
  const expiry = setTimeout(ended.resolve, limits.maxDurationMs);
  stream.onAbort(ended.resolve);
  const stopFollowing = follow((event, data) => stream.writeSSE({ event, data }), ended.resolve);

  await stream.write(`retry: ${RECONNECT_DELAY_MS}\n\n`);
  await ended.promise;

  stopFollowing();
  clearInterval(heartbeat);
  clearTimeout(expiry);
}
