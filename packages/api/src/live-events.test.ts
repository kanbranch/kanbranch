import {
  BOARD_CHANGES_CHANNEL,
  type DatabaseConnection,
  MEMBERSHIP_CHANGES_CHANNEL,
  WORKSPACE_CHANGES_CHANNEL,
} from "@kanbranch/db";
import { describe, expect, it, type Mock, vi } from "vitest";
import { ChangeHub, type ChangeWatcher, feedFromDatabase, LiveEvents } from "./live-events";

function watcher(): { changed: Mock<() => void>; closed: Mock<() => void> } {
  return { changed: vi.fn(), closed: vi.fn() };
}

describe("ChangeHub", () => {
  it("tells only the watchers of the changed board", () => {
    const events = new ChangeHub();
    const onBoard = watcher();
    const elsewhere = watcher();
    events.watch("board", onBoard);
    events.watch("other", elsewhere);

    events.publish("board");

    expect(onBoard.changed).toHaveBeenCalledOnce();
    expect(elsewhere.changed).not.toHaveBeenCalled();
  });

  it("stops telling a watcher once it stops watching", () => {
    const events = new ChangeHub();
    const first = watcher();
    const stop = events.watch("board", first);
    events.watch("board", watcher());

    stop();
    events.publish("board");

    expect(first.changed).not.toHaveBeenCalled();
    expect(events.watcherCount("board")).toBe(1);
  });

  it("tells every watcher after notifications may have been lost", () => {
    const events = new ChangeHub();
    const onBoard = watcher();
    const onOther = watcher();
    events.watch("board", onBoard);
    events.watch("other", onOther);

    events.publishAll();

    expect(onBoard.changed).toHaveBeenCalledOnce();
    expect(onOther.changed).toHaveBeenCalledOnce();
  });

  it("keeps telling the others when one watcher throws", () => {
    const events = new ChangeHub();
    const failing: ChangeWatcher = {
      changed: () => {
        throw new Error("stream gone");
      },
      closed: () => {},
    };
    const healthy = watcher();
    events.watch("board", failing);
    events.watch("board", healthy);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    events.publish("board");

    expect(healthy.changed).toHaveBeenCalledOnce();
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
  });

  it("is fed from the database, each channel retrying until it can listen", async () => {
    const events = new LiveEvents();
    const watchers = [watcher(), watcher(), watcher()] as const;
    events.boards.watch("board", watchers[0]);
    events.workspaces.watch("workspace", watchers[1]);
    events.members.watch("user", watchers[2]);
    const attempts = new Map<string, number>();
    const notifiers = new Map<string, (payload: string) => void>();
    const reconnects: (() => void)[] = [];
    const connection: Pick<DatabaseConnection, "listen"> = {
      listen: async (channel, onNotify, onReconnect) => {
        const attempt = (attempts.get(channel) ?? 0) + 1;
        attempts.set(channel, attempt);
        if (attempt === 1) {
          throw new Error("connection refused");
        }
        notifiers.set(channel, onNotify);
        reconnects.push(onReconnect);
        return { unlisten: async () => {} };
      },
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await feedFromDatabase(connection, events, 0);
    notifiers.get(BOARD_CHANGES_CHANNEL)?.("board");
    notifiers.get(WORKSPACE_CHANGES_CHANNEL)?.("workspace");
    notifiers.get(MEMBERSHIP_CHANGES_CHANNEL)?.("user");
    notifiers.get(BOARD_CHANGES_CHANNEL)?.("other");
    for (const reconnect of reconnects) {
      reconnect();
    }

    expect([...attempts.values()]).toEqual([2, 2, 2]);
    expect(logged).toHaveBeenCalledTimes(3);
    for (const { changed } of watchers) {
      // Once after listening late, once for the notification, once after reconnecting.
      expect(changed).toHaveBeenCalledTimes(3);
    }
    logged.mockRestore();
  });

  it("closes every watch on close, and new ones at once", () => {
    const events = new ChangeHub();
    const open = watcher();
    events.watch("board", open);

    events.close();
    const late = watcher();
    events.watch("board", late);

    expect(open.closed).toHaveBeenCalledOnce();
    expect(late.closed).toHaveBeenCalledOnce();
    expect(events.watcherCount("board")).toBe(0);
  });
});
