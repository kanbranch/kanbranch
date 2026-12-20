import type { WorkspaceRole } from "@kanbranch/api-client";
import { ensureOk, unwrap } from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { workspaceMembersQuery, workspaceQuery } from "@/api/queries";

// Member changes are rare and the API enforces rules the page can't fully see (a workspace
// keeps an owner), so they wait for the answer instead of showing it first.

export function useAddMember(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; role: WorkspaceRole }) =>
      unwrap(
        api.POST("/api/v1/workspaces/{workspaceId}/members", {
          params: { path: { workspaceId } },
          body,
        }),
      ),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: workspaceMembersQuery(workspaceId).queryKey }),
  });
}

/** Changes a member's role. Refreshes every workspace, since the viewer's own role may change. */
export function useChangeRole(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: WorkspaceRole }) =>
      unwrap(
        api.PATCH("/api/v1/workspaces/{workspaceId}/members/{userId}", {
          params: { path: { workspaceId, userId } },
          body: { role },
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["workspaces"] }),
  });
}

/**
 * Removes a member, or the viewer themselves, which is leaving.
 *
 * @param onRemoved Runs once the API removed them, before the removal counts as done, so live
 *   updates leave the workspace alone meanwhile: e.g. leaving its pages after leaving it.
 */
export function useRemoveMember(workspaceId: string, onRemoved?: () => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: workspaceQuery(workspaceId).queryKey,
    mutationFn: (userId: string) =>
      ensureOk(
        api.DELETE("/api/v1/workspaces/{workspaceId}/members/{userId}", {
          params: { path: { workspaceId, userId } },
        }),
      ),
    onSuccess: onRemoved,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: workspaceMembersQuery(workspaceId).queryKey }),
  });
}
