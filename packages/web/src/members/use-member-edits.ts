import type { WorkspaceRole } from "@kanbranch/api-client";
import { ensureOk, unwrap } from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import {
  workspaceAgentsQuery,
  workspaceInvitationsQuery,
  workspaceMembersQuery,
  workspaceQuery,
} from "@/api/queries";

// Member changes are rare and the API enforces rules the page can't fully see (a workspace
// keeps an owner), so they wait for the answer instead of showing it first.

/** Adds someone by their email, or invites them when no account has confirmed it. */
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
      Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceMembersQuery(workspaceId).queryKey }),
        queryClient.invalidateQueries({
          queryKey: workspaceInvitationsQuery(workspaceId).queryKey,
        }),
      ]),
  });
}

/** Changes the role an invited person gets. */
export function useChangeInvitation(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ invitationId, role }: { invitationId: string; role: WorkspaceRole }) =>
      unwrap(
        api.PATCH("/api/v1/workspaces/{workspaceId}/invitations/{invitationId}", {
          params: { path: { workspaceId, invitationId } },
          body: { role },
        }),
      ),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: workspaceInvitationsQuery(workspaceId).queryKey }),
  });
}

export function useCancelInvitation(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      ensureOk(
        api.DELETE("/api/v1/workspaces/{workspaceId}/invitations/{invitationId}", {
          params: { path: { workspaceId, invitationId } },
        }),
      ),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: workspaceInvitationsQuery(workspaceId).queryKey }),
  });
}

/**
 * Changes a member's role, and with `revokeTokens` revokes the agent tokens they issued.
 * Refreshes every workspace, since the viewer's own role may change.
 */
export function useChangeRole(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      role,
      revokeTokens,
    }: {
      userId: string;
      role: WorkspaceRole;
      revokeTokens: boolean;
    }) =>
      unwrap(
        api.PATCH("/api/v1/workspaces/{workspaceId}/members/{userId}", {
          params: { path: { workspaceId, userId } },
          body: { role, ...(revokeTokens && { revokeTokens }) },
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["workspaces"] }),
  });
}

/**
 * Removes a member, or the viewer themselves, which is leaving. With `revokeTokens`, revokes the
 * agent tokens they issued too.
 *
 * @param onRemoved Runs once the API removed them, before the removal counts as done, so live
 *   updates leave the workspace alone meanwhile: e.g. leaving its pages after leaving it.
 */
export function useRemoveMember(workspaceId: string, onRemoved?: () => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: workspaceQuery(workspaceId).queryKey,
    mutationFn: ({ userId, revokeTokens }: { userId: string; revokeTokens: boolean }) =>
      ensureOk(
        api.DELETE("/api/v1/workspaces/{workspaceId}/members/{userId}", {
          params: {
            path: { workspaceId, userId },
            query: revokeTokens ? { revokeTokens: "true" } : {},
          },
        }),
      ),
    onSuccess: onRemoved,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: workspaceMembersQuery(workspaceId).queryKey }),
        queryClient.invalidateQueries({ queryKey: workspaceAgentsQuery(workspaceId).queryKey }),
      ]),
  });
}
