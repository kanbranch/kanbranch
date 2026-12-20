import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeEventSource } from "@/testing";
import { followEvents } from "./event-stream";

function latestSource(): FakeEventSource {
  const source = FakeEventSource.opened.at(-1);
  if (source === undefined) throw new Error("No event stream was opened.");
  return source;
}

const URL = "/api/v1/events";

/** Follows the stream, calling `onChange` on each `change` event and each reconnection. */
function follow(onChange: () => void): () => void {
  return followEvents(URL, { on: { change: onChange }, reconnected: onChange });
}

beforeEach(() => {
  FakeEventSource.opened = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("followEvents", () => {
  it("calls back on each change and on reconnecting, not on first connecting", () => {
    const onChange = vi.fn();
    const stop = follow(onChange);
    const source = latestSource();

    source.connect();
    source.emit("change");
    source.fail({ givesUp: false });
    source.connect();
    stop();

    expect(source.url).toBe(URL);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(source.readyState).toBe(FakeEventSource.CLOSED);
  });

  it("hands each event its data", () => {
    const onWorkspace = vi.fn();
    const stop = followEvents(URL, { on: { workspace: onWorkspace }, reconnected: () => {} });

    latestSource().connect();
    latestSource().emit("workspace", '{"workspaceId":"w"}');
    stop();

    expect(onWorkspace).toHaveBeenCalledWith('{"workspaceId":"w"}');
  });

  it("reopens streams the browser gave up on, waiting longer each time", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const stop = follow(onChange);
    latestSource().connect();

    latestSource().fail({ givesUp: true });
    vi.advanceTimersByTime(1_999);
    expect(FakeEventSource.opened).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.opened).toHaveLength(2);

    latestSource().fail({ givesUp: true });
    vi.advanceTimersByTime(2_000);
    expect(FakeEventSource.opened).toHaveLength(2);
    vi.advanceTimersByTime(2_000);
    expect(FakeEventSource.opened).toHaveLength(3);

    latestSource().connect();
    expect(onChange).toHaveBeenCalledOnce();
    stop();
  });

  it("reopens a stream that stayed silent too long, as one a proxy left hanging", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const stop = follow(onChange);
    const hanging = latestSource();
    hanging.connect();

    vi.advanceTimersByTime(30_000);
    hanging.emit("ping");
    vi.advanceTimersByTime(39_999);
    expect(FakeEventSource.opened).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.opened).toHaveLength(2);
    expect(hanging.readyState).toBe(FakeEventSource.CLOSED);

    latestSource().connect();
    expect(onChange).toHaveBeenCalledOnce();
    stop();
  });

  it("closes the stream while the page is in the back/forward cache, and catches up after", () => {
    const onChange = vi.fn();
    const stop = follow(onChange);
    const before = latestSource();
    before.connect();

    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    expect(before.readyState).toBe(FakeEventSource.CLOSED);
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));

    expect(FakeEventSource.opened).toHaveLength(2);
    latestSource().connect();
    expect(onChange).toHaveBeenCalledOnce();

    stop();
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    expect(FakeEventSource.opened).toHaveLength(2);
    expect(latestSource().readyState).toBe(FakeEventSource.CLOSED);
  });

  it("stops retrying once stopped", () => {
    vi.useFakeTimers();
    const stop = follow(() => {});
    latestSource().fail({ givesUp: true });

    stop();
    vi.advanceTimersByTime(60_000);

    expect(FakeEventSource.opened).toHaveLength(1);
  });
});
