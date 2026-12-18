import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followBoard, useBoardEvents } from "./use-board-events";
import { useBoardMutation } from "./use-board-mutation";

/** Stands in for the browser's EventSource, which jsdom lacks. Tests drive it by hand. */
class FakeEventSource extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  static opened: FakeEventSource[] = [];

  readonly url: string;
  readyState = FakeEventSource.CONNECTING;

  constructor(url: string) {
    super();
    this.url = url;
    FakeEventSource.opened.push(this);
  }

  close(): void {
    this.readyState = FakeEventSource.CLOSED;
  }

  connect(): void {
    this.readyState = FakeEventSource.OPEN;
    this.dispatchEvent(new Event("open"));
  }

  emit(type: string): void {
    this.dispatchEvent(new MessageEvent(type, { data: "{}" }));
  }

  /** A dropped connection the browser retries, or an error answer it gives up on. */
  fail({ givesUp }: { givesUp: boolean }): void {
    this.readyState = givesUp ? FakeEventSource.CLOSED : FakeEventSource.CONNECTING;
    this.dispatchEvent(new Event("error"));
  }
}

function latestSource(): FakeEventSource {
  const source = FakeEventSource.opened.at(-1);
  if (source === undefined) throw new Error("No event stream was opened.");
  return source;
}

beforeEach(() => {
  FakeEventSource.opened = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("followBoard", () => {
  it("calls back on each change and on reconnecting, not on first connecting", () => {
    const onChange = vi.fn();
    const stop = followBoard("board-1", onChange);
    const source = latestSource();

    source.connect();
    source.emit("change");
    source.fail({ givesUp: false });
    source.connect();
    stop();

    expect(source.url).toBe("/api/v1/boards/board-1/events");
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(source.readyState).toBe(FakeEventSource.CLOSED);
  });

  it("reopens streams the browser gave up on, waiting longer each time", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const stop = followBoard("board-1", onChange);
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
    const stop = followBoard("board-1", onChange);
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
    const stop = followBoard("board-1", onChange);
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
    const stop = followBoard("board-1", () => {});
    latestSource().fail({ givesUp: true });

    stop();
    vi.advanceTimersByTime(60_000);

    expect(FakeEventSource.opened).toHaveLength(1);
  });
});

describe("useBoardEvents", () => {
  function setUp() {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    return { queryClient, invalidate, wrapper };
  }

  it("fetches the board again when it changes", () => {
    const { invalidate, wrapper } = setUp();
    renderHook(() => useBoardEvents("board-1"), { wrapper });

    latestSource().emit("change");

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["boards", "board-1"] });
  });

  it("leaves the board alone while a write to it is in progress", async () => {
    const { queryClient, invalidate, wrapper } = setUp();
    const { result } = renderHook(
      () => {
        useBoardEvents("board-1");
        return useBoardMutation("board-1", {
          mutationFn: () => new Promise<void>(() => {}),
          expected: (board) => board,
        });
      },
      { wrapper },
    );

    act(() => result.current.mutate(undefined));
    await waitFor(() => expect(queryClient.isMutating()).toBe(1));
    latestSource().emit("change");

    expect(invalidate).not.toHaveBeenCalled();
  });

  it("closes the stream on unmount", () => {
    const { wrapper } = setUp();
    const { unmount } = renderHook(() => useBoardEvents("board-1"), { wrapper });

    unmount();

    expect(latestSource().readyState).toBe(FakeEventSource.CLOSED);
  });
});
