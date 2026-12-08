import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import { type SSEStreamingApi, streamSSE } from "hono/streaming";
import type { BoardEvents } from "../board-events";
import { type AppEnv, principalOf } from "../principal";
import { createRouter, notFound, problemContent } from "../problem";
import { findBoard } from "../store/boards";

/** How long a stream lives, and how often it shows it is alive. */
export interface StreamLimits {
  /**
   * Interval between `ping` events. They keep proxies from closing quiet streams, and let
   * clients tell a quiet stream from a dead one, which some proxies leave open.
   */
  readonly heartbeatMs: number;
  /** Age at which a stream ends. The client reconnects, which checks its access again. */
  readonly maxDurationMs: number;
}

export const DEFAULT_STREAM_LIMITS: StreamLimits = {
  heartbeatMs: 15_000,
  maxDurationMs: 5 * 60_000,
};

/** How long browsers wait before reconnecting a stream that ended. */
const RECONNECT_DELAY_MS = 2_000;

const boardEventsRoute = createRoute({
  method: "get",
  path: "/boards/{boardId}/events",
  tags: ["Boards"],
  summary: "Follow a board's changes as server-sent events",
  description: [
    'Sends a `change` event, with data `{"boardId": "..."}`, after every committed change to the board, its columns, cards or dependencies, whoever made it. Fetch the board again to see what changed.',
    `A \`ping\` event every ${DEFAULT_STREAM_LIMITS.heartbeatMs / 1_000} seconds keeps the stream alive. A client that hears nothing for longer should treat the stream as dead and reconnect.`,
    `The stream ends after ${DEFAULT_STREAM_LIMITS.maxDurationMs / 60_000} minutes or when the server shuts down. Browsers' \`EventSource\` reconnects by itself. After any reconnection, fetch the board again: changes made in between sent no event.`,
  ].join("\n\n"),
  request: { params: z.object({ boardId: z.uuid() }) },
  responses: {
    200: {
      description: "A stream of `change` and `ping` events.",
      content: { "text/event-stream": { schema: z.string() } },
    },
    404: problemContent("No such board."),
  },
});

export function boardEventRoutes({
  db,
  events,
  limits,
}: {
  db: Database;
  events: BoardEvents;
  limits: StreamLimits;
}): OpenAPIHono<AppEnv> {
  return createRouter().openapi(boardEventsRoute, async (c) => {
    const { boardId } = c.req.valid("param");
    if ((await findBoard(db, boardId, principalOf(c).userId)) === undefined) {
      throw notFound("Board", boardId);
    }
    // nginx buffers responses by default, which would hold events back.
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, (stream) => followBoard(stream, boardId, events, limits));
  });
}

/**
 * Writes an event to `stream` for each change to `boardId`, until the client leaves, the
 * stream reaches its age limit or `events` closes.
 *
 * Starts watching before its first `await`, so no change is missed once the response exists.
 */
async function followBoard(
  stream: SSEStreamingApi,
  boardId: string,
  events: BoardEvents,
  limits: StreamLimits,
): Promise<void> {
  const ended = Promise.withResolvers<void>();
  const data = JSON.stringify({ boardId });
  const heartbeat = setInterval(
    () => void stream.writeSSE({ event: "ping", data: "" }),
    limits.heartbeatMs,
  );
  const expiry = setTimeout(ended.resolve, limits.maxDurationMs);
  stream.onAbort(ended.resolve);
  const stopWatching = events.watch(boardId, {
    changed: () => void stream.writeSSE({ event: "change", data }),
    closed: ended.resolve,
  });

  await stream.write(`retry: ${RECONNECT_DELAY_MS}\n\n`);
  await ended.promise;

  stopWatching();
  clearInterval(heartbeat);
  clearTimeout(expiry);
}
