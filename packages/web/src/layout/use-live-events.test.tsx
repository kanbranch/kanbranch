import { QueryClient, QueryClientProvider, useMutation } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBoardMutation } from "@/boards/use-board-mutation";
import { FakeEventSource } from "@/testing";
import { useLiveEvents, workspaceIdOf } from "./use-live-events";

function latestSource(): FakeEventSource {
  const source = FakeEventSource.opened.at(-1);
  if (source === undefined) throw new Error("No event stream was opened.");
  return source;
}

function setUp() {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, invalidate, wrapper };
}

/** The query keys `invalidate` was called with, in order. */
function invalidatedKeys(invalidate: ReturnType<typeof setUp>["invalidate"]): unknown[] {
  return invalidate.mock.calls.map(([filters]) => filters?.queryKey);
}

beforeEach(() => {
  FakeEventSource.opened = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useLiveEvents", () => {
  it("follows the viewer's stream, with the board the page shows", () => {
    const { wrapper } = setUp();
    const { rerender } = renderHook(({ boardId }) => useLiveEvents(boardId), {
      wrapper,
      initialProps: { boardId: undefined as string | undefined },
    });
    expect(latestSource().url).toBe("/api/v1/events");

    rerender({ boardId: "board-1" });

    expect(FakeEventSource.opened.map(({ url, readyState }) => [url, readyState])).toEqual([
      ["/api/v1/events", FakeEventSource.CLOSED],
      ["/api/v1/events?boardId=board-1", FakeEventSource.CONNECTING],
    ]);
  });

  it("fetches the board again when it changes", () => {
    const { invalidate, wrapper } = setUp();
    renderHook(() => useLiveEvents("board-1"), { wrapper });

    latestSource().emit("board");

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["boards", "board-1"] });
  });

  it("leaves the board alone while a write to it is in progress", async () => {
    const { queryClient, invalidate, wrapper } = setUp();
    const { result } = renderHook(
      () => {
        useLiveEvents("board-1");
        return useBoardMutation("board-1", {
          mutationFn: () => new Promise<void>(() => {}),
          expected: (board) => board,
        });
      },
      { wrapper },
    );

    act(() => result.current.mutate(undefined));
    await waitFor(() => expect(queryClient.isMutating()).toBe(1));
    latestSource().emit("board");

    expect(invalidate).not.toHaveBeenCalled();
  });

  it("fetches a workspace, and the list of workspaces, again when it changes", () => {
    const { invalidate, wrapper } = setUp();
    renderHook(() => useLiveEvents(undefined), { wrapper });

    latestSource().emit("workspace", '{"workspaceId":"acme"}');

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["workspaces"], exact: true });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["workspaces", "acme"] });
  });

  it("leaves a workspace alone while it is being left or deleted", async () => {
    const { queryClient, invalidate, wrapper } = setUp();
    const { result } = renderHook(
      () => {
        useLiveEvents(undefined);
        return useMutation({
          mutationKey: ["workspaces", "acme"],
          mutationFn: () => new Promise<void>(() => {}),
        });
      },
      { wrapper },
    );

    act(() => result.current.mutate());
    await waitFor(() => expect(queryClient.isMutating()).toBe(1));
    latestSource().emit("workspace", '{"workspaceId":"acme"}');

    expect(invalidatedKeys(invalidate)).toEqual([["workspaces"]]);
  });

  it("fetches every workspace again when the viewer joins or leaves one, and after reconnecting", () => {
    const { invalidate, wrapper } = setUp();
    renderHook(() => useLiveEvents("board-1"), { wrapper });
    const source = latestSource();

    source.connect();
    source.emit("workspaces");
    source.fail({ givesUp: false });
    source.connect();

    expect(invalidatedKeys(invalidate)).toEqual([
      ["workspaces"],
      ["boards", "board-1"],
      ["workspaces"],
    ]);
  });

  it("closes the stream on unmount", () => {
    const { wrapper } = setUp();
    const { unmount } = renderHook(() => useLiveEvents("board-1"), { wrapper });

    unmount();

    expect(latestSource().readyState).toBe(FakeEventSource.CLOSED);
  });
});

describe("workspaceIdOf", () => {
  it("reads the workspace an event names, and nothing from anything else", () => {
    expect(workspaceIdOf('{"workspaceId":"acme"}')).toBe("acme");
    expect(workspaceIdOf("{}")).toBeUndefined();
    expect(workspaceIdOf("not json")).toBeUndefined();
  });
});
