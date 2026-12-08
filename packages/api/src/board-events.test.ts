import type { DatabaseConnection } from "@kanbranch/db";
import { describe, expect, it, type Mock, vi } from "vitest";
import { BoardEvents, type BoardWatcher, feedFromDatabase } from "./board-events";

function watcher(): { changed: Mock<() => void>; closed: Mock<() => void> } {
  return { changed: vi.fn(), closed: vi.fn() };
}

describe("BoardEvents", () => {
  it("tells only the watchers of the changed board", () => {
    const events = new BoardEvents();
    const onBoard = watcher();
    const elsewhere = watcher();
    events.watch("board", onBoard);
    events.watch("other", elsewhere);

    events.publish("board");

    expect(onBoard.changed).toHaveBeenCalledOnce();
    expect(elsewhere.changed).not.toHaveBeenCalled();
  });

  it("stops telling a watcher once it stops watching", () => {
    const events = new BoardEvents();
    const first = watcher();
    const stop = events.watch("board", first);
    events.watch("board", watcher());

    stop();
    events.publish("board");

    expect(first.changed).not.toHaveBeenCalled();
    expect(events.watcherCount("board")).toBe(1);
  });

  it("tells every watcher after notifications may have been lost", () => {
    const events = new BoardEvents();
    const onBoard = watcher();
    const onOther = watcher();
    events.watch("board", onBoard);
    events.watch("other", onOther);

    events.publishAll();

    expect(onBoard.changed).toHaveBeenCalledOnce();
    expect(onOther.changed).toHaveBeenCalledOnce();
  });

  it("keeps telling the others when one watcher throws", () => {
    const events = new BoardEvents();
    const failing: BoardWatcher = {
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

  it("is fed from the database, retrying until it can listen", async () => {
    const events = new BoardEvents();
    const onBoard = watcher();
    events.watch("board", onBoard);
    let attempts = 0;
    let notify: (payload: string) => void = () => {};
    let reconnect: () => void = () => {};
    const connection: Pick<DatabaseConnection, "listen"> = {
      listen: async (_channel, onNotify, onReconnect) => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error("connection refused");
        }
        notify = onNotify;
        reconnect = onReconnect;
        return { unlisten: async () => {} };
      },
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await feedFromDatabase(connection, events, 0);
    notify("board");
    notify("other");
    reconnect();

    expect(attempts).toBe(2);
    expect(logged).toHaveBeenCalledOnce();
    // Once after listening late, once for the notification, once after reconnecting.
    expect(onBoard.changed).toHaveBeenCalledTimes(3);
    logged.mockRestore();
  });

  it("closes every watch on close, and new ones at once", () => {
    const events = new BoardEvents();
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
