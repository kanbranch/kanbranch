import { QueryClient, queryOptions } from "@tanstack/react-query";
import { ApiError, api, unwrap } from "./client";

// Query keys are hierarchical so later writes and live updates can invalidate whole branches,
// e.g. everything under ["boards", boardId].

export function workspacesQuery() {
  return queryOptions({
    queryKey: ["workspaces"],
    queryFn: ({ signal }) => unwrap(api.GET("/api/v1/workspaces", { signal })),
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

/** Retries network and server failures, but not client errors such as a 404, which won't change. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) =>
          failureCount < MAX_RETRIES && !(error instanceof ApiError && error.status < 500),
      },
    },
  });
}
