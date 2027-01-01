import type { Preference, Problem, Workspace } from "@kanbranch/api-client";
import { DEFAULT_BOARD_COLUMNS } from "@kanbranch/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { onTestFinished, vi } from "vitest";
import { sessionQuery } from "@/api/queries";
import type { Session } from "@/auth/auth-client";
import { createAppRouter } from "@/router";

// Test-only helpers: the whole app in jsdom, signed in, over a fake API.

/** What the app asked the API, with the body parsed. */
export interface RecordedRequest {
  readonly method: string;
  /** With its query string, if any, which routes leave out. */
  readonly path: string;
  readonly body: unknown;
  /** Its `If-Match` header, only when it has one. */
  readonly ifMatch?: string;
}

/** Answers one route. `body` is the parsed request body, if any. A promise answers later. */
export type Answer = (body: unknown) => Response | Promise<Response>;

/** A fake KanBranch API, recording every request. */
export interface FakeApi {
  readonly requests: RecordedRequest[];
  /** Answers `route`, e.g. `POST /api/v1/workspaces`, replacing any earlier answer. */
  readonly on: (route: string, answer: Answer) => FakeApi;
  /** Requests with `method` (e.g. `PATCH`), in the order they were sent. */
  readonly sent: (method: string) => RecordedRequest[];
  readonly fetch: (request: Request) => Promise<Response>;
  /**
   * The viewer's preferences, which it lists and which a PUT of one changes, unless a test
   * answers those routes itself.
   */
  readonly preferences: Preference[];
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

export function problem(fields: Omit<Problem, "type" | "title"> & { type?: string }): Response {
  return new Response(JSON.stringify({ type: "about:blank", title: "Error", ...fields }), {
    status: fields.status,
    headers: { "Content-Type": "application/problem+json" },
  });
}

const TIMESTAMPS = { createdAt: "2026-12-06T10:00:00.000Z", updatedAt: "2026-12-06T10:00:00.000Z" };

export function fixtureWorkspace(fields: Partial<Workspace> = {}): Workspace {
  return {
    id: "workspace",
    name: "Acme",
    description: "",
    role: "owner",
    ...TIMESTAMPS,
    lastActivityAt: TIMESTAMPS.updatedAt,
    newBoardColumns: [...DEFAULT_BOARD_COLUMNS],
    ...fields,
  };
}

const SESSION: Session = {
  user: {
    id: "ada",
    name: "Ada",
    email: "ada@example.com",
    emailVerified: false,
    image: null,
    createdAt: new Date(TIMESTAMPS.createdAt),
    updatedAt: new Date(TIMESTAMPS.updatedAt),
  },
  session: {
    id: "session",
    userId: "ada",
    token: "token",
    expiresAt: new Date("2027-01-01T00:00:00.000Z"),
    ipAddress: null,
    userAgent: null,
    createdAt: new Date(TIMESTAMPS.createdAt),
    updatedAt: new Date(TIMESTAMPS.updatedAt),
  },
};

/** Ada's session, with `user` fields changed, for components that read it. */
export function fixtureSession(user: Partial<Session["user"]> = {}): Session {
  return { ...SESSION, user: { ...SESSION.user, ...user } };
}

/** A preference's path: the account's own, or about a workspace or a board. */
const PREFERENCE_PATH = /^\/api\/v1\/(?:(workspaces|boards)\/([^/]+)\/)?preferences\/([^/]+)$/;

/**
 * An API that answers 404 to everything until a test adds it with `on`, except for what the app
 * asks on any page: the sidebar's list of workspaces, which starts empty, the server's source
 * code, which has no address, and the viewer's preferences, which it keeps.
 */
export function fakeApi(): FakeApi {
  const requests: RecordedRequest[] = [];
  const preferences: Preference[] = [];
  const routes = new Map<string, Answer>([
    ["GET /api/v1/workspaces", () => json({ items: [] })],
    [
      "GET /api/v1/about",
      () => json({ sourceUrl: null, supportEmail: null, signInProviders: [], signUps: "open" }),
    ],
    ["GET /api/v1/preferences", () => json({ items: preferences })],
  ]);

  /** Keeps the preference a PUT to `path` sets, if it sets one. */
  function preferenceAnswer(method: string, path: string): Answer | undefined {
    const match = method === "PUT" ? PREFERENCE_PATH.exec(path) : null;
    if (match === null) {
      return undefined;
    }
    const [, kind, ownerId = null, name = ""] = match;
    const boardId = kind === "boards" ? ownerId : null;
    const workspaceId = kind === "workspaces" ? ownerId : null;
    return (body) => {
      const kept = preferences.findIndex(
        (preference) =>
          preference.name === name &&
          preference.boardId === boardId &&
          (boardId !== null || preference.workspaceId === workspaceId),
      );
      const saved: Preference = {
        name,
        // The API names a board's workspace, which the fake knows only from what it keeps.
        workspaceId: preferences[kept]?.workspaceId ?? workspaceId,
        boardId,
        value:
          typeof body === "object" && body !== null && "value" in body ? String(body.value) : "",
        updatedAt: TIMESTAMPS.updatedAt,
      };
      preferences.splice(kept === -1 ? preferences.length : kept, kept === -1 ? 0 : 1, saved);
      return json(saved);
    };
  }

  const fake: FakeApi = {
    requests,
    preferences,
    on(route, answer) {
      routes.set(route, answer);
      return fake;
    },
    sent: (method) => requests.filter((request) => request.method === method),
    async fetch(request) {
      const { pathname: path, search } = new URL(request.url);
      const text = await request.text();
      const body: unknown = text === "" ? undefined : JSON.parse(text);
      const ifMatch = request.headers.get("If-Match");
      requests.push({
        method: request.method,
        path: path + search,
        body,
        ...(ifMatch !== null && { ifMatch }),
      });
      const answer =
        routes.get(`${request.method} ${path}`) ?? preferenceAnswer(request.method, path);
      return answer === undefined
        ? problem({ status: 404, detail: `No fake route for ${request.method} ${path}.` })
        : answer(body);
    },
  };
  return fake;
}

/** Stands in for the browser's EventSource, which jsdom lacks. Tests drive it by hand. */
export class FakeEventSource extends EventTarget {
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

  emit(type: string, data = "{}"): void {
    this.dispatchEvent(new MessageEvent(type, { data }));
  }

  /** A dropped connection the browser retries, or an error answer it gives up on. */
  fail({ givesUp }: { givesUp: boolean }): void {
    this.readyState = givesUp ? FakeEventSource.CLOSED : FakeEventSource.CONNECTING;
    this.dispatchEvent(new Event("error"));
  }
}

/** Stands in for the browser's EventSource, which jsdom lacks. It never says anything. */
class SilentEventSource extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  readyState = SilentEventSource.CONNECTING;

  close(): void {
    this.readyState = SilentEventSource.CLOSED;
  }
}

/** Stands in, until the test ends, for the browser APIs React Flow measures with. */
export function stubReactFlowApis(): void {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal(
    "DOMMatrixReadOnly",
    class {
      readonly m22: number;
      constructor(transform: string) {
        const scale = /scale\(([\d.]+)\)/.exec(transform)?.[1];
        this.m22 = scale === undefined ? 1 : Number(scale);
      }
    },
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
}

/** Makes the screen as narrow as a phone's until the test ends. */
export function stubNarrowScreen(): void {
  const matchMedia = window.matchMedia;
  const spy = vi
    .spyOn(window, "matchMedia")
    .mockImplementation((media) =>
      Object.assign(matchMedia(media), { matches: media === "(width < 48rem)" }),
    );
  onTestFinished(() => {
    spy.mockRestore();
  });
}

/** Answers `fetch` with `api` until the test ends. */
export function stubFetch(api: FakeApi): void {
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    api.fetch(new Request(input, init)),
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
}

/**
 * Renders the whole app at `path`, signed in as Ada, with `api` answering its calls.
 *
 * @param signedIn Leave it out for Ada's session; false renders the app signed out.
 * @returns The router, to check where the app went.
 */
export function renderApp(
  path: string,
  api: FakeApi,
  { signedIn = true }: { signedIn?: boolean } = {},
): ReturnType<typeof createAppRouter> {
  stubFetch(api);
  vi.stubGlobal("EventSource", SilentEventSource);
  // The router restores scroll positions on navigation, which jsdom doesn't do.
  const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  onTestFinished(() => {
    vi.unstubAllGlobals();
    scrollTo.mockRestore();
  });

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(sessionQuery().queryKey, signedIn ? SESSION : null);
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

/** Opens the select field `select` and picks the option named `name`, which it then shows. */
export async function choose(
  select: HTMLElement,
  name: string,
  shown: string = name,
): Promise<void> {
  fireEvent.click(select);
  const option = await screen.findByRole("option", { name });
  // The menu takes a click only when it also began on the option.
  fireEvent.pointerDown(option);
  fireEvent.click(option);
  await within(select).findByText(shown);
}
