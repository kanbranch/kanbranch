import { type CardScale, ensureOk, type LevelColor, unwrap } from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { workspaceScalesQuery } from "@/api/queries";
import type { LevelPlacement } from "./level-moves";

// Level changes wait for the API's answer: they are rare, and boards that use the levels
// refetch them once they are made.

/** Refreshes the workspace's scales, and the boards that show their levels, once a change settles. */
function useRefreshLevels(workspaceId: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: workspaceScalesQuery(workspaceId).queryKey }),
      // Every board query, as `boardQuery` keys them: the workspace's boards show its levels.
      queryClient.invalidateQueries({ queryKey: ["boards"] }),
    ]);
  };
}

/** Adds a level last on its scale. */
export function useAddLevel(workspaceId: string) {
  const refresh = useRefreshLevels(workspaceId);
  return useMutation({
    mutationFn: ({ scaleId, name }: { scaleId: string; name: string }) =>
      unwrap(
        api.POST("/api/v1/scales/{scaleId}/levels", {
          params: { path: { scaleId } },
          body: { name },
        }),
      ),
    onSettled: refresh,
  });
}

/** Renames a level or changes its color. */
export function useUpdateLevel(workspaceId: string) {
  const refresh = useRefreshLevels(workspaceId);
  return useMutation({
    mutationFn: ({ levelId, ...changes }: { levelId: string; name?: string; color?: LevelColor }) =>
      unwrap(
        api.PATCH("/api/v1/levels/{levelId}", { params: { path: { levelId } }, body: changes }),
      ),
    onSettled: refresh,
  });
}

export function useMoveLevel(workspaceId: string) {
  const refresh = useRefreshLevels(workspaceId);
  return useMutation({
    mutationFn: ({ levelId, beforeId }: LevelPlacement) =>
      unwrap(
        api.POST("/api/v1/levels/{levelId}/move", {
          params: { path: { levelId } },
          body: beforeId === undefined ? {} : { beforeId },
        }),
      ),
    onSettled: refresh,
  });
}

/** Deletes a level, moving its cards to `moveCardsTo`, or leaving them without a level if null. */
export function useDeleteLevel(workspaceId: string) {
  const refresh = useRefreshLevels(workspaceId);
  return useMutation({
    mutationFn: ({ levelId, moveCardsTo }: { levelId: string; moveCardsTo: string | null }) =>
      ensureOk(
        api.DELETE("/api/v1/levels/{levelId}", {
          params: {
            path: { levelId },
            query: moveCardsTo === null ? {} : { moveCardsTo },
          },
        }),
      ),
    onSettled: refresh,
  });
}

/**
 * Gives a board a copy of its workspace's levels of a kind, which its cards move to and which
 * then change apart from the workspace's.
 */
export function useOwnScale(boardId: string, workspaceId: string) {
  const refresh = useRefreshLevels(workspaceId);
  return useMutation({
    mutationFn: (kind: CardScale) =>
      unwrap(
        api.PUT("/api/v1/boards/{boardId}/scales/{kind}", { params: { path: { boardId, kind } } }),
      ),
    onSettled: refresh,
  });
}

/**
 * Puts a board back on its workspace's levels of a kind, deleting its own. Its cards keep a level
 * whose name the workspace's have, whatever its case, and lose the others.
 */
export function useSharedScale(boardId: string, workspaceId: string) {
  const refresh = useRefreshLevels(workspaceId);
  return useMutation({
    mutationFn: (kind: CardScale) =>
      ensureOk(
        api.DELETE("/api/v1/boards/{boardId}/scales/{kind}", {
          params: { path: { boardId, kind } },
        }),
      ),
    onSettled: refresh,
  });
}
