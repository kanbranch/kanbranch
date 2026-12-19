import { ensureOk, type LevelColor, unwrap } from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { workspaceTagsQuery } from "@/api/queries";

// Tag changes wait for the API's answer, as level changes do: the boards that show the tags
// refetch them once they are made.

/** Refreshes the workspace's tags, and the boards that show them, once a change settles. */
function useRefreshTags(workspaceId: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: workspaceTagsQuery(workspaceId).queryKey }),
      // Every board query, as `boardQuery` keys them: the workspace's boards show its tags.
      queryClient.invalidateQueries({ queryKey: ["boards"] }),
    ]);
  };
}

/** Makes a tag, in the color the API picks unless given one. */
export function useCreateTag(workspaceId: string) {
  const refresh = useRefreshTags(workspaceId);
  return useMutation({
    mutationFn: (body: { name: string; color?: LevelColor }) =>
      unwrap(
        api.POST("/api/v1/workspaces/{workspaceId}/tags", {
          params: { path: { workspaceId } },
          body,
        }),
      ),
    onSettled: refresh,
  });
}

/** Renames a tag or changes its color. */
export function useUpdateTag(workspaceId: string) {
  const refresh = useRefreshTags(workspaceId);
  return useMutation({
    mutationFn: ({ tagId, ...changes }: { tagId: string; name?: string; color?: LevelColor }) =>
      unwrap(api.PATCH("/api/v1/tags/{tagId}", { params: { path: { tagId } }, body: changes })),
    onSettled: refresh,
  });
}

/** Deletes a tag, which its cards lose. */
export function useDeleteTag(workspaceId: string) {
  const refresh = useRefreshTags(workspaceId);
  return useMutation({
    mutationFn: (tagId: string) =>
      ensureOk(api.DELETE("/api/v1/tags/{tagId}", { params: { path: { tagId } } })),
    onSettled: refresh,
  });
}
