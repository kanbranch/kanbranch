import type { Agent, AgentRole, ApiToken, Workspace } from "@kanbranch/api-client";
import { canManageRole, roleAllows } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { workspaceAgentsQuery, workspaceQuery } from "@/api/queries";
import { ConfirmButton } from "@/components/confirm-button";
import { ErrorMessage } from "@/components/error-message";
import { InlineRename } from "@/components/inline-rename";
import { MAX_NAME_LENGTH } from "@/components/name-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { choiceOf } from "@/lib/choice";
import { ROLE_LABELS } from "@/members/member-rows";
import { WorkspaceHeader } from "@/workspaces/workspace-header";
import { agentRoleChoices, timeAgo, tokenUseText } from "./agent-text";
import { type IssuedToken, IssuedTokenDialog } from "./issued-token-dialog";
import { mcpUrl } from "./mcp-connection";
import {
  useCreateAgent,
  useDeleteAgent,
  useIssueToken,
  useRevokeToken,
  useUpdateAgent,
} from "./use-agent-edits";

/** A workspace's agents and their tokens, with creating, changing and deleting both. */
export function AgentsPage({ workspaceId }: { workspaceId: string }) {
  const workspace = useQuery(workspaceQuery(workspaceId));
  const agents = useQuery(workspaceAgentsQuery(workspaceId));
  const [issued, setIssued] = useState<IssuedToken | undefined>(undefined);
  const [showingIssued, setShowingIssued] = useState(false);

  if (workspace.isError) {
    return <ErrorMessage title="Could not load the workspace." error={workspace.error} />;
  }
  if (agents.isError) {
    return <ErrorMessage title="Could not load the agents." error={agents.error} />;
  }
  if (workspace.isPending || agents.isPending) {
    return <p className="p-6 text-muted-foreground">Loading agents...</p>;
  }
  const viewerRole = workspace.data.role;
  const count = agents.data.items.length;
  const showIssued = (token: IssuedToken) => {
    setIssued(token);
    setShowingIssued(true);
  };

  return (
    <div className="flex flex-col">
      <WorkspaceHeader workspace={workspace.data} page="Agents" />
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 p-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-semibold text-2xl">Agents</h1>
          <p className="text-muted-foreground text-sm">
            Agents let software, such as AI assistants, work in this workspace through the API. Each
            acts with the role you give it and signs its requests with a token. They connect to the
            MCP server at{" "}
            <code className="font-mono text-xs wrap-anywhere">
              {mcpUrl(window.location.origin)}
            </code>
            .
          </p>
        </div>
        {roleAllows(viewerRole, "manageMembers") && (
          <AddAgentForm
            workspaceId={workspaceId}
            roles={agentRoleChoices(viewerRole)}
            onIssued={showIssued}
          />
        )}
        <section aria-labelledby="agent-list" className="flex flex-col gap-2">
          <h2 id="agent-list" className="font-medium text-muted-foreground text-sm">
            {count === 1 ? "1 agent" : `${count} agents`}
          </h2>
          {count === 0 ? (
            <p className="text-muted-foreground text-sm">No agents yet.</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border bg-card">
              {agents.data.items.map((agent) => (
                <AgentItem
                  key={agent.id}
                  agent={agent}
                  workspace={workspace.data}
                  onIssued={showIssued}
                />
              ))}
            </ul>
          )}
        </section>
      </main>
      <IssuedTokenDialog
        issued={issued}
        open={showingIssued}
        onClose={() => setShowingIssued(false)}
      />
    </div>
  );
}

function AddAgentForm({
  workspaceId,
  roles,
  onIssued,
}: {
  workspaceId: string;
  roles: readonly AgentRole[];
  onIssued: (issued: IssuedToken) => void;
}) {
  const createAgent = useCreateAgent(workspaceId);
  const [name, setName] = useState("");
  const [role, setRole] = useState<AgentRole>("member");

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    try {
      const { agent, token } = await createAgent.mutateAsync({ name, role });
      setName("");
      onIssued({ agentName: agent.name, secret: token.secret });
    } catch {
      // The form shows the reason below.
    }
  }

  return (
    <section aria-labelledby="add-agent" className="flex flex-col gap-3">
      <h2 id="add-agent" className="font-medium text-muted-foreground text-sm">
        Create an agent
      </h2>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void submit(event)}>
        <div className="flex min-w-56 flex-1 flex-col gap-1.5">
          <Label htmlFor="agent-name">Name</Label>
          <Input
            id="agent-name"
            required
            maxLength={MAX_NAME_LENGTH}
            placeholder="e.g. Planning assistant"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="agent-role">Role</Label>
          <NativeSelect
            id="agent-role"
            value={role}
            onChange={(event) => setRole(choiceOf(event.target.value, roles))}
          >
            {roles.map((choice) => (
              <NativeSelectOption key={choice} value={choice}>
                {ROLE_LABELS[choice]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" disabled={createAgent.isPending}>
          {createAgent.isPending ? "Creating..." : "Create agent"}
        </Button>
      </form>
      {createAgent.isError && (
        <p role="alert" className="text-destructive text-sm">
          {errorMessage(createAgent.error)}
        </p>
      )}
    </section>
  );
}

function AgentItem({
  agent,
  workspace,
  onIssued,
}: {
  agent: Agent;
  workspace: Workspace;
  onIssued: (issued: IssuedToken) => void;
}) {
  const updateAgent = useUpdateAgent(workspace.id);
  const deleteAgent = useDeleteAgent(workspace.id);
  const issueToken = useIssueToken(workspace.id);
  const canManage = canManageRole(workspace.role, agent.role);
  const roleChoices = canManage ? agentRoleChoices(workspace.role) : [];

  async function chooseRole(role: AgentRole): Promise<void> {
    try {
      await updateAgent.mutateAsync({ agentId: agent.id, changes: { role } });
    } catch (error) {
      toast.error(`Could not change the role of ${agent.name}.`, {
        description: errorMessage(error),
      });
    }
  }

  async function issue(): Promise<void> {
    try {
      const token = await issueToken.mutateAsync(agent.id);
      onIssued({ agentName: agent.name, secret: token.secret });
    } catch (error) {
      toast.error(`Could not issue a token for ${agent.name}.`, {
        description: errorMessage(error),
      });
    }
  }

  async function remove(): Promise<void> {
    try {
      await deleteAgent.mutateAsync(agent.id);
      toast.success(`Deleted ${agent.name}.`);
    } catch (error) {
      toast.error(`Could not delete ${agent.name}.`, { description: errorMessage(error) });
    }
  }

  return (
    <li className="flex flex-col gap-2 px-3 py-2">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          {canManage ? (
            <InlineRename
              className="font-medium text-sm"
              name={agent.name}
              label={`agent ${agent.name}`}
              onRename={(name) => updateAgent.mutateAsync({ agentId: agent.id, changes: { name } })}
            />
          ) : (
            <span className="truncate font-medium text-sm">{agent.name}</span>
          )}
          <span className="text-muted-foreground text-xs">
            Created {timeAgo(agent.createdAt, new Date())}
          </span>
        </div>
        {roleChoices.length > 0 ? (
          <NativeSelect
            size="sm"
            aria-label={`Role of ${agent.name}`}
            value={agent.role}
            disabled={updateAgent.isPending}
            onChange={(event) => void chooseRole(choiceOf(event.target.value, roleChoices))}
          >
            {roleChoices.map((choice) => (
              <NativeSelectOption key={choice} value={choice}>
                {ROLE_LABELS[choice]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          <span className="text-muted-foreground text-sm">{ROLE_LABELS[agent.role]}</span>
        )}
        {canManage && (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={issueToken.isPending}
              aria-label={`New token for ${agent.name}`}
              onClick={() => void issue()}
            >
              New token
            </Button>
            <ConfirmButton
              label="Delete"
              ariaLabel={`Delete ${agent.name}`}
              title={`Delete ${agent.name}?`}
              description="Its tokens stop working at once. Cards it made stay."
              pending={deleteAgent.isPending}
              onConfirm={() => void remove()}
            />
          </>
        )}
      </div>
      <TokenList agent={agent} workspaceId={workspace.id} canManage={canManage} />
    </li>
  );
}

function TokenList({
  agent,
  workspaceId,
  canManage,
}: {
  agent: Agent;
  workspaceId: string;
  canManage: boolean;
}) {
  if (agent.tokens.length === 0) {
    return (
      <p className="text-muted-foreground text-xs">
        No tokens: it can't call the API until it gets one.
      </p>
    );
  }
  return (
    <ul aria-label={`Tokens of ${agent.name}`} className="flex flex-col gap-1">
      {agent.tokens.map((token) => (
        <TokenItem
          key={token.id}
          token={token}
          agent={agent}
          workspaceId={workspaceId}
          canManage={canManage}
        />
      ))}
    </ul>
  );
}

function TokenItem({
  token,
  agent,
  workspaceId,
  canManage,
}: {
  token: ApiToken;
  agent: Agent;
  workspaceId: string;
  canManage: boolean;
}) {
  const revokeToken = useRevokeToken(workspaceId);
  const now = new Date();

  async function revoke(): Promise<void> {
    try {
      await revokeToken.mutateAsync({ agentId: agent.id, tokenId: token.id });
      toast.success(`Revoked token ${token.hint}... of ${agent.name}.`);
    } catch (error) {
      toast.error(`Could not revoke token ${token.hint}...`, { description: errorMessage(error) });
    }
  }

  return (
    <li className="flex items-center gap-3 rounded-md bg-muted/50 px-2 py-1 text-xs">
      <code className="font-mono">{token.hint}...</code>
      <span className="text-muted-foreground">Created {timeAgo(token.createdAt, now)}</span>
      <span className="text-muted-foreground">{tokenUseText(token.lastUsedAt, now)}</span>
      {canManage && (
        <div className="ml-auto">
          <ConfirmButton
            label="Revoke"
            ariaLabel={`Revoke token ${token.hint}`}
            title={`Revoke token ${token.hint}...?`}
            description={`Requests from ${agent.name} with this token fail from now on. Its other tokens keep working.`}
            pending={revokeToken.isPending}
            onConfirm={() => void revoke()}
          />
        </div>
      )}
    </li>
  );
}
