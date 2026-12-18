import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { boardQuery } from "@/api/queries";

/** First wait before reopening a stream the browser gave up on; doubles up to the maximum. */
const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 60_000;

/** Silence after which a stream counts as dead. The API pings every 15 seconds. */
const STALE_AFTER_MS = 40_000;

/**
 * Follows the API's event stream for `boardId`, calling `onChange` after each change to the
 * board and after each reconnection, since changes made meanwhile sent no event.
 *
 * Browsers reconnect dropped streams by themselves, but give up on error answers, such as a
 * 502 while the API restarts, and can't see a stream a proxy left open after the API went
 * away. Those are reopened here: the first with a growing wait, the second once it has been
 * silent for too long.
 *
 * The stream also closes while the page is hidden in the browser's back/forward cache, where it
 * would hold one of the few connections browsers open to a server over HTTP/1.1, and opens
 * again when the page comes back.
 *
 * @returns A function that stops following.
 */
export function followBoard(boardId: string, onChange: () => void): () => void {
  const url = `/api/v1/boards/${encodeURIComponent(boardId)}/events`;
  let source: EventSource | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let staleness: ReturnType<typeof setTimeout> | undefined;
  let retryDelay = FIRST_RETRY_MS;
  let hasOpened = false;

  function connect(): void {
    const current = new EventSource(url);
    source = current;
    const heardFrom = () => {
      clearTimeout(staleness);
      staleness = setTimeout(() => {
        current.close();
        connect();
      }, STALE_AFTER_MS);
    };

    heardFrom();
    current.addEventListener("open", () => {
      heardFrom();
      retryDelay = FIRST_RETRY_MS;
      if (hasOpened) {
        onChange();
      }
      hasOpened = true;
    });
    current.addEventListener("ping", heardFrom);
    current.addEventListener("change", () => {
      heardFrom();
      onChange();
    });
    current.addEventListener("error", () => {
      if (current.readyState === EventSource.CLOSED) {
        clearTimeout(staleness);
        retry = setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
      }
    });
  }

  function disconnect(): void {
    clearTimeout(retry);
    clearTimeout(staleness);
    source?.close();
    source = undefined;
  }

  function shown(event: PageTransitionEvent): void {
    if (event.persisted && source === undefined) {
      retryDelay = FIRST_RETRY_MS;
      connect();
    }
  }

  connect();
  window.addEventListener("pagehide", disconnect);
  window.addEventListener("pageshow", shown);
  return () => {
    disconnect();
    window.removeEventListener("pagehide", disconnect);
    window.removeEventListener("pageshow", shown);
  };
}

/**
 * Keeps the cached board current while a page shows it, by fetching it again whenever the API
 * says it changed, whoever changed it.
 */
export function useBoardEvents(boardId: string): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const { queryKey } = boardQuery(boardId);
    return followBoard(boardId, () => {
      // A write in progress fetches the board when it settles; fetching now would briefly
      // replace the change it shows with the board from before it.
      if (queryClient.isMutating({ mutationKey: queryKey }) === 0) {
        void queryClient.invalidateQueries({ queryKey });
      }
    });
  }, [queryClient, boardId]);
}
