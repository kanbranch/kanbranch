import { ApiError, unwrap } from "@kanbranch/api-client";
import {
  infiniteQueryOptions,
  MutationCache,
  QueryCache,
  QueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { authClient, type Session, unwrapAuth } from "@/auth/auth-client";
import { api } from "./client";

// Query keys are hierarchical so later writes and live updates can invalidate whole branches,
// e.g. everything under ["boards", boardId].

/** The signed-in user and their session, or null when signed out. */
export function sessionQuery() {
  return queryOptions({
    queryKey: ["session"],
    queryFn: (): Promise<Session | null> => unwrapAuth(authClient.getSession()),
    staleTime: 5 * 60 * 1000,
  });
}

/** Whether the viewer has a password, which people who sign in through a provider may lack. */
export function hasPasswordQuery() {
  return queryOptions({
    queryKey: ["has-password"],
    queryFn: async (): Promise<boolean> => {
      const accounts = await unwrapAuth(authClient.listAccounts());
      return accounts?.some(({ providerId }) => providerId === "credential") ?? true;
    },
  });
}

/** What the server says about itself. It answers without a session, and only changes its mind
 * about sign-ups, once someone made its first account. */
export function aboutQuery() {
  return queryOptions({
    queryKey: ["about"],
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/about", { signal })),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** The viewer's preferences: their account's own, and those about their workspaces and boards. */
export function preferencesQuery() {
  return queryOptions({
    queryKey: ["preferences"],
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/preferences", { signal })),
  });
}

/** The arrangements of a board's tree the viewer saved under a name, by name. */
export function savedTreesQuery(boardId: string) {
  return queryOptions({
    queryKey: ["saved-trees", boardId],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/boards/{boardId}/saved-trees", {
          params: { path: { boardId } },
          signal,
        }),
      ),
  });
}

export function workspacesQuery() {
  return queryOptions({
    queryKey: ["workspaces"],
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/workspaces", { signal })),
  });
}

export function workspaceQuery(workspaceId: string) {
  return queryOptions({
    queryKey: ["workspaces", workspaceId],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}", { params: { path: { workspaceId } }, signal }),
      ),
  });
}

export function workspaceMembersQuery(workspaceId: string) {
  return queryOptions({
    queryKey: ["workspaces", workspaceId, "members"],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}/members", {
          params: { path: { workspaceId } },
          signal,
        }),
      ),
  });
}

/** Who is invited to a workspace, which only its owners and admins may see. */
export function workspaceInvitationsQuery(workspaceId: string) {
  return queryOptions({
    queryKey: ["workspaces", workspaceId, "invitations"],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}/invitations", {
          params: { path: { workspaceId } },
          signal,
        }),
      ),
  });
}

export function workspaceAgentsQuery(workspaceId: string) {
  return queryOptions({
    queryKey: ["workspaces", workspaceId, "agents"],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}/agents", {
          params: { path: { workspaceId } },
          signal,
        }),
      ),
  });
}

/** The workspace's own scales, which its boards rate cards on until a board takes its own. */
export function workspaceScalesQuery(workspaceId: string) {
  return queryOptions({
    queryKey: ["workspaces", workspaceId, "scales"],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}/scales", {
          params: { path: { workspaceId } },
          signal,
        }),
      ),
  });
}

/** The workspace's tags, by name, which its boards share. */
export function workspaceTagsQuery(workspaceId: string) {
  return queryOptions({
    queryKey: ["workspaces", workspaceId, "tags"],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}/tags", {
          params: { path: { workspaceId } },
          signal,
        }),
      ),
  });
}

export function workspaceBoardsQuery(workspaceId: string) {
  return queryOptions({
    queryKey: ["workspaces", workspaceId, "boards"],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}/boards", {
          params: { path: { workspaceId } },
          signal,
        }),
      ),
  });
}

/** The card people call `#number` in the workspace, whatever its board. */
export function workspaceCardQuery(workspaceId: string, number: number) {
  return queryOptions({
    queryKey: ["workspaces", workspaceId, "cards", number],
    queryFn: ({ signal }) =>
      unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}/cards/{number}", {
          params: { path: { workspaceId, number } },
          signal,
        }),
      ),
  });
}

export function boardQuery(boardId: string) {
  return queryOptions({
    queryKey: ["boards", boardId],
    queryFn: ({ signal }) =>
      unwrap(api.GET("/api/v1/boards/{boardId}", { params: { path: { boardId } }, signal })),
  });
}

/** How many entries of a board's history each page holds. */
export const HISTORY_PAGE_SIZE = 50;

/**
 * A board's history, newest first, a page at a time. It sits under the board's key, so whatever
 * refreshes the board refreshes it too.
 */
export function boardHistoryQuery(boardId: string) {
  return infiniteQueryOptions({
    queryKey: ["boards", boardId, "history"],
    queryFn: ({ pageParam, signal }) =>
      unwrap(
        api.GET("/api/v1/boards/{boardId}/history", {
          params: {
            path: { boardId },
            query: { limit: HISTORY_PAGE_SIZE, ...(pageParam && { before: pageParam }) },
          },
          signal,
        }),
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.items.length < HISTORY_PAGE_SIZE ? undefined : lastPage.items.at(-1)?.id,
  });
}

/**
 * Forgets everything cached for whoever was signed in. What the server says about itself stays:
 * it is the same for everyone, and the sign-in page may be waiting for it.
 */
export function forgetViewer(queryClient: QueryClient): void {
  const [about] = aboutQuery().queryKey;
  queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== about });
  queryClient.getMutationCache().clear();
}

const MAX_RETRIES = 3;

/**
 * Retries network and server failures, but not client errors such as a 404, which won't change.
 *
 * @param onUnauthorized Called when the API answers 401, e.g. after the session expired.
 */
export function createQueryClient(onUnauthorized: () => void): QueryClient {
  const onError = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      onUnauthorized();
    }
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        retry: (failureCount, error) =>
          failureCount < MAX_RETRIES && !(error instanceof ApiError && error.status < 500),
      },
    },
  });
}
