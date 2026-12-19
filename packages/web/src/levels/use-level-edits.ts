import { ensureOk, unwrap } from "@kanbranch/api-client";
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

export function useRenameLevel(workspaceId: string) {
  const refresh = useRefreshLevels(workspaceId);
  return useMutation({
    mutationFn: ({ levelId, name }: { levelId: string; name: string }) =>
      unwrap(
        api.PATCH("/api/v1/levels/{levelId}", { params: { path: { levelId } }, body: { name } }),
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
