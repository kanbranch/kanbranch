import {
  BOARD_CHANGES_CHANNEL,
  type DatabaseConnection,
  MEMBERSHIP_CHANGES_CHANNEL,
  WORKSPACE_CHANGES_CHANNEL,
} from "@kanbranch/db";

/** Someone following a board, workspace or user within this process, such as an event stream. */
export interface ChangeWatcher {
  /** What it watches changed, or may have. */
  readonly changed: () => void;
  /** No more changes will come, e.g. because the server is shutting down. */
  readonly closed: () => void;
}

/**
 * Hands changes to whoever watches each id in this API process, for one kind of thing, such as
 * boards.
 */
export class ChangeHub {
  readonly #watchers = new Map<string, Set<ChangeWatcher>>();
  #isClosed = false;

  /**
   * Starts telling `watcher` about changes to `id`. Once closed, calls its `closed` at once.
   *
   * @returns A function that stops watching.
   */
  watch(id: string, watcher: ChangeWatcher): () => void {
    if (this.#isClosed) {
      watcher.closed();
      return () => {};
    }
    const watchers = this.#watchers.get(id) ?? new Set<ChangeWatcher>();
    watchers.add(watcher);
    this.#watchers.set(id, watchers);
    return () => {
      watchers.delete(watcher);
      if (watchers.size === 0 && this.#watchers.get(id) === watchers) {
        this.#watchers.delete(id);
      }
    };
  }

  /** Tells everyone watching `id` that it changed. */
  publish(id: string): void {
    for (const watcher of [...(this.#watchers.get(id) ?? [])]) {
      notify(watcher, "changed");
    }
  }

  /** Tells every watcher what it watches may have changed, e.g. after notifications were lost. */
  publishAll(): void {
    for (const id of [...this.#watchers.keys()]) {
      this.publish(id);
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

  /** How many watchers `id` has. */
  watcherCount(id: string): number {
    return this.#watchers.get(id)?.size ?? 0;
  }
}

/**
 * The changes event streams pass on, in this API process: to boards, to workspaces and what
 * their pages show, and to who belongs to which workspace, by user.
 *
 * The server feeds them Postgres notifications, which every process receives, so watchers hear
 * of changes made through any process.
 */
export class LiveEvents {
  readonly boards = new ChangeHub();
  readonly workspaces = new ChangeHub();
  readonly members = new ChangeHub();

  /** Ends every watch, for shutdown. */
  close(): void {
    this.boards.close();
    this.workspaces.close();
    this.members.close();
  }
}

/**
 * Feeds `events` from the database's change notifications. Retries every `retryMs` until it can
 * listen, so the server may start before the database.
 */
export async function feedFromDatabase(
  connection: Pick<DatabaseConnection, "listen">,
  events: LiveEvents,
  retryMs = 5_000,
): Promise<void> {
  const feeds: [channel: string, hub: ChangeHub][] = [
    [BOARD_CHANGES_CHANNEL, events.boards],
    [WORKSPACE_CHANGES_CHANNEL, events.workspaces],
    [MEMBERSHIP_CHANGES_CHANNEL, events.members],
  ];
  await Promise.all(feeds.map(([channel, hub]) => feedHub(connection, channel, hub, retryMs)));
}

async function feedHub(
  connection: Pick<DatabaseConnection, "listen">,
  channel: string,
  hub: ChangeHub,
  retryMs: number,
): Promise<void> {
  for (;;) {
    try {
      await connection.listen(
        channel,
        (id) => hub.publish(id),
        () => hub.publishAll(),
      );
      // Streams may have opened while it was retrying.
      hub.publishAll();
      return;
    } catch (error) {
      console.error(`Could not listen on ${channel}; retrying in ${retryMs} ms:`, error);
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
  }
}

/** Calls one watcher, so a failing one can't keep the others from hearing. */
function notify(watcher: ChangeWatcher, event: keyof ChangeWatcher): void {
  try {
    watcher[event]();
  } catch (error) {
    console.error(`A change watcher failed on ${event}:`, error);
  }
}
