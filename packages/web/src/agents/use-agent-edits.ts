import type { AgentRole } from "@kanbranch/api-client";
import { ensureOk, unwrap } from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { workspaceAgentsQuery } from "@/api/queries";

// Like member changes, agent changes wait for the API's answer: they are rare, and a new
// token only exists once the API has made it.

/** Refreshes the workspace's agents once a change settles. */
function useRefreshAgents(workspaceId: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: workspaceAgentsQuery(workspaceId).queryKey });
}

/** Creates an agent. The answer carries its first token, which the API never shows again. */
export function useCreateAgent(workspaceId: string) {
  const refresh = useRefreshAgents(workspaceId);
  return useMutation({
    mutationFn: (body: { name: string; role: AgentRole; tokenExpiresAt: string | null }) =>
      unwrap(
        api.POST("/api/v1/workspaces/{workspaceId}/agents", {
          params: { path: { workspaceId } },
          body,
        }),
      ),
    onSettled: refresh,
  });
}

/** What an agent update sends: a new name, a new role, or both. */
export interface AgentChanges {
  readonly name?: string;
  readonly role?: AgentRole;
}

/** Renames an agent or changes its role. */
export function useUpdateAgent(workspaceId: string) {
  const refresh = useRefreshAgents(workspaceId);
  return useMutation({
    mutationFn: ({ agentId, changes }: { agentId: string; changes: AgentChanges }) =>
      unwrap(
        api.PATCH("/api/v1/agents/{agentId}", { params: { path: { agentId } }, body: changes }),
      ),
    onSettled: refresh,
  });
}

export function useDeleteAgent(workspaceId: string) {
  const refresh = useRefreshAgents(workspaceId);
  return useMutation({
    mutationFn: (agentId: string) =>
      ensureOk(api.DELETE("/api/v1/agents/{agentId}", { params: { path: { agentId } } })),
    onSettled: refresh,
  });
}

/**
 * Issues another token for an agent, which stops working at `expiresAt` unless it is null.
 * The answer is the only place its secret appears.
 */
export function useIssueToken(workspaceId: string) {
  const refresh = useRefreshAgents(workspaceId);
  return useMutation({
    mutationFn: ({ agentId, expiresAt }: { agentId: string; expiresAt: string | null }) =>
      unwrap(
        api.POST("/api/v1/agents/{agentId}/tokens", {
          params: { path: { agentId } },
          body: { expiresAt },
        }),
      ),
    onSettled: refresh,
  });
}

export function useRevokeToken(workspaceId: string) {
  const refresh = useRefreshAgents(workspaceId);
  return useMutation({
    mutationFn: ({ agentId, tokenId }: { agentId: string; tokenId: string }) =>
      ensureOk(
        api.DELETE("/api/v1/agents/{agentId}/tokens/{tokenId}", {
          params: { path: { agentId, tokenId } },
        }),
      ),
    onSettled: refresh,
  });
}
