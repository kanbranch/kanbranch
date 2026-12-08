import { BOARD_CHANGES_CHANNEL, type DatabaseConnection } from "@kanbranch/db";

/** Someone following a board within this process, such as an open event stream. */
export interface BoardWatcher {
  /** Something on the board changed, or may have. */
  readonly changed: () => void;
  /** No more changes will come, e.g. because the server is shutting down. */
  readonly closed: () => void;
}

/**
 * Hands board changes to whoever watches each board in this API process.
 *
 * The server feeds it Postgres notifications, which every process receives, so watchers hear
 * of changes made through any process.
 */
export class BoardEvents {
  readonly #watchers = new Map<string, Set<BoardWatcher>>();
  #isClosed = false;

  /**
   * Starts telling `watcher` about changes to `boardId`. Once closed, calls its `closed` at once.
   *
   * @returns A function that stops watching.
   */
  watch(boardId: string, watcher: BoardWatcher): () => void {
    if (this.#isClosed) {
      watcher.closed();
      return () => {};
    }
    const watchers = this.#watchers.get(boardId) ?? new Set<BoardWatcher>();
    watchers.add(watcher);
    this.#watchers.set(boardId, watchers);
    return () => {
      watchers.delete(watcher);
      if (watchers.size === 0 && this.#watchers.get(boardId) === watchers) {
        this.#watchers.delete(boardId);
      }
    };
  }

  /** Tells everyone watching `boardId` that it changed. */
  publish(boardId: string): void {
    for (const watcher of [...(this.#watchers.get(boardId) ?? [])]) {
      notify(watcher, "changed");
    }
  }

  /** Tells every watcher their board may have changed, e.g. after notifications were lost. */
  publishAll(): void {
    for (const boardId of [...this.#watchers.keys()]) {
      this.publish(boardId);
    }
  }

  /** Ends every watch, for shutdown. */
  close(): void {
    this.#isClosed = true;
    const watchers = [...this.#watchers.values()].flatMap((set) => [...set]);
    this.#watchers.clear();
    for (const watcher of watchers) {
      notify(watcher, "closed");
    }
  }

  /** How many watchers `boardId` has. */
  watcherCount(boardId: string): number {
    return this.#watchers.get(boardId)?.size ?? 0;
  }
}

/**
 * Feeds `events` from the database's board change notifications. Retries every `retryMs`
 * until it can listen, so the server may start before the database.
 */
export async function feedFromDatabase(
  connection: Pick<DatabaseConnection, "listen">,
  events: BoardEvents,
  retryMs = 5_000,
): Promise<void> {
  for (;;) {
    try {
      await connection.listen(
        BOARD_CHANGES_CHANNEL,
        (boardId) => events.publish(boardId),
        () => events.publishAll(),
      );
      // Streams may have opened while it was retrying.
      events.publishAll();
      return;
    } catch (error) {
      console.error(`Could not listen for board changes; retrying in ${retryMs} ms:`, error);
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
  }
}

/** Calls one watcher, so a failing one can't keep the others from hearing. */
function notify(watcher: BoardWatcher, event: keyof BoardWatcher): void {
  try {
    watcher[event]();
  } catch (error) {
    console.error(`A board watcher failed on ${event}:`, error);
  }
}
