import { type ApiClient, unwrap } from "@kanbranch/api-client";
import { fetchBoard } from "./results";

/** How to wait for a board to change. */
export interface ChangeWait {
  /**
   * A `lastActivityAt` the board had, from an earlier read. When it changed after that, the wait
   * ends at once, so changes made between reading the board and waiting count too.
   */
  readonly since?: string | undefined;
  /** How long to wait at most. */
  readonly timeoutMs: number;
  /** Ends the wait early, as one without a change, e.g. when the client cancels the call. */
  readonly signal?: AbortSignal | undefined;
}

/**
 * Waits until someone changes `boardId`, following the API's event stream, and says whether
 * they did before the wait ran out or the stream ended.
 */
export async function waitForChange(
  api: ApiClient,
  boardId: string,
  { since, timeoutMs, signal }: ChangeWait,
): Promise<boolean> {
  const stopped = new AbortController();
  const stop = () => stopped.abort();
  const timer = setTimeout(stop, timeoutMs);
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const stream = await unwrap(
      api.GET("/api/v1/boards/{boardId}/events", {
        params: { path: { boardId } },
        parseAs: "stream",
        signal: stopped.signal,
      }),
    );
    if (stream === null) {
      throw new Error(`KanBranch sent no event stream for board ${boardId}.`);
    }
    // The stream reports every change from here on; the board shows those before it.
    if (since !== undefined && (await changedSince(api, boardId, since))) {
      void stream.cancel();
      return true;
    }
    return await heardChange(stream, stopped.signal);
  } catch (error) {
    if (stopped.signal.aborted) {
      return false;
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
    stop();
  }
}

async function changedSince(api: ApiClient, boardId: string, since: string): Promise<boolean> {
  const board = await fetchBoard(api, boardId);
  return Date.parse(board.lastActivityAt) > Date.parse(since);
}

/** Reads `stream` until it carries a `change` event, it ends, or `signal` aborts. */
async function heardChange(
  stream: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): Promise<boolean> {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  // A stream the API serves in the same process ignores the request's signal: cancel it here.
  const cancel = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    let pending = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return false;
      }
      const { names, rest } = completeEvents(pending + value);
      if (names.includes("change")) {
        return true;
      }
      pending = rest;
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}

/**
 * The names of the whole server-sent events in `text`, which a blank line ends, and the text
 * after the last of them, which more may follow. Events without a name are `message`s.
 */
export function completeEvents(text: string): { names: string[]; rest: string } {
  const blocks = text.replace(/\r\n?/g, "\n").split("\n\n");
  const rest = blocks.pop() ?? "";
  const names = blocks.map((block) => {
    const nameLine = block.split("\n").find((line) => line.startsWith("event:"));
    return nameLine === undefined ? "message" : nameLine.slice("event:".length).trim();
  });
  return { names, rest };
}
