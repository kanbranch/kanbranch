import { ApiError, unwrap } from "@kanbranch/api-client";
import { MutationCache, QueryCache, QueryClient, queryOptions } from "@tanstack/react-query";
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

export function boardQuery(boardId: string) {
  return queryOptions({
    queryKey: ["boards", boardId],
    queryFn: ({ signal }) =>
      unwrap(api.GET("/api/v1/boards/{boardId}", { params: { path: { boardId } }, signal })),
  });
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
