import { type ColumnPreset, ensureOk, unwrap } from "@kanbranch/api-client";
import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { api } from "@/api/client";
import { workspaceQuery, workspacesQuery } from "@/api/queries";

// Workspace changes wait for the API's answer: they are rare, and a new workspace only has an
// id once the API has made it.

/** Refreshes the list of the viewer's workspaces, leaving each workspace's own queries be. */
export function refreshWorkspaces(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey, exact: true });
}

/**
 * Goes home from a workspace the viewer can no longer open, after leaving or deleting it, and
 * forgets the workspace.
 */
export function useExitWorkspace(workspaceId: string): () => Promise<void> {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { queryKey } = workspacesQuery();

  return async () => {
    // Home lists every workspace with its boards, so this one has to leave the list before.
    await queryClient.cancelQueries({ queryKey, exact: true });
    queryClient.setQueryData(
      queryKey,
      (list) => list && { ...list, items: list.items.filter(({ id }) => id !== workspaceId) },
    );
    await navigate({ to: "/" });
    // Only once no page shows the workspace, or that page would fetch it again and fail.
    queryClient.removeQueries({ queryKey: workspaceQuery(workspaceId).queryKey });
    await refreshWorkspaces(queryClient);
  };
}

/** Creates a workspace with the viewer as its owner. */
export function useCreateWorkspace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => unwrap(api.POST("/api/v1/workspaces", { body: { name } })),
    onSuccess: (workspace) =>
      queryClient.setQueryData(workspaceQuery(workspace.id).queryKey, workspace),
    onSettled: () => refreshWorkspaces(queryClient),
  });
}

/** Renames a workspace or changes its description, which owners and admins may. */
export function useEditWorkspace(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: { name?: string; description?: string }) =>
      unwrap(
        api.PATCH("/api/v1/workspaces/{workspaceId}", {
          params: { path: { workspaceId } },
          body: changes,
        }),
      ),
    onSuccess: (workspace) =>
      queryClient.setQueryData(workspaceQuery(workspaceId).queryKey, workspace),
    onSettled: () => refreshWorkspaces(queryClient),
  });
}

/**
 * Saves the columns a workspace's new boards start with, or null for the default ones, which
 * owners and admins may. Saves go one at a time, so the last change made is the one kept.
 */
export function useSaveNewBoardColumns(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: `workspaces/${workspaceId}/new-board-columns` },
    mutationFn: (newBoardColumns: ColumnPreset[] | null) =>
      unwrap(
        api.PATCH("/api/v1/workspaces/{workspaceId}", {
          params: { path: { workspaceId } },
          body: { newBoardColumns },
        }),
      ),
    onSuccess: (workspace) => {
      queryClient.setQueryData(workspaceQuery(workspaceId).queryKey, workspace);
      // Other workspaces copy them from the list, without holding up the next save.
      void refreshWorkspaces(queryClient);
    },
  });
}

/** Deletes a workspace with everything in it, then goes to the home page. */
export function useDeleteWorkspace(workspaceId: string) {
  const exitWorkspace = useExitWorkspace(workspaceId);
  return useMutation({
    // Live updates leave the workspace alone while it goes, until its pages are left.
    mutationKey: workspaceQuery(workspaceId).queryKey,
    mutationFn: () =>
      ensureOk(
        api.DELETE("/api/v1/workspaces/{workspaceId}", { params: { path: { workspaceId } } }),
      ),
    onSuccess: exitWorkspace,
  });
}
