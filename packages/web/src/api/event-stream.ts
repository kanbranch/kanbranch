/** First wait before reopening a stream the browser gave up on; doubles up to the maximum. */
const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 60_000;

/** Silence after which a stream counts as dead. The API pings every 15 seconds. */
const STALE_AFTER_MS = 40_000;

/** What to do as a stream of server-sent events goes on. */
export interface StreamHandlers {
  /** What to do on each kind of event the stream sends, with its data. */
  readonly on: Readonly<Record<string, (data: string) => void>>;
  /** Runs after each reconnection, since changes made meanwhile sent no event. */
  readonly reconnected: () => void;
}

/**
 * Follows one of the API's event streams, at `url`.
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
export function followEvents(url: string, { on, reconnected }: StreamHandlers): () => void {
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
        reconnected();
      }
      hasOpened = true;
    });
    current.addEventListener("ping", heardFrom);
    for (const [name, handle] of Object.entries(on)) {
      current.addEventListener(name, (event) => {
        heardFrom();
        handle(event instanceof MessageEvent ? String(event.data) : "");
      });
    }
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
