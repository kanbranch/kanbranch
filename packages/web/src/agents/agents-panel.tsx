import type { Agent, AgentRole, ApiToken, Workspace } from "@kanbranch/api-client";
import { canManageRole, roleAllows } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { BotIcon, PlusIcon } from "lucide-react";
import { type FormEvent, type Ref, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { workspaceAgentsQuery } from "@/api/queries";
import { ConfirmButton, ConfirmDialog } from "@/components/confirm-button";
import { ErrorMessage } from "@/components/error-message";
import { InlineRename } from "@/components/inline-rename";
import { MAX_NAME_LENGTH } from "@/components/name-form";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useReturnFocus } from "@/components/use-return-focus";
import { choiceOf } from "@/lib/choice";
import { timeAgo } from "@/lib/relative-time";
import { ROLE_LABELS } from "@/members/member-rows";
import { RoleMenu } from "@/members/role-menu";
import {
  agentRoleChoices,
  expiryOf,
  hasExpired,
  TOKEN_LIFETIME_LABELS,
  TOKEN_LIFETIMES,
  type TokenLifetime,
  tokenExpiryText,
  tokenUseText,
} from "./agent-text";
import { type IssuedToken, IssuedTokenDialog } from "./issued-token-dialog";
import { mcpUrl } from "./mcp-connection";
import {
  useCreateAgent,
  useDeleteAgent,
  useIssueToken,
  useRevokeToken,
  useUpdateAgent,
} from "./use-agent-edits";

/**
 * A workspace's agents and their tokens, with adding, changing and deleting both for the roles
 * allowed to. A new token's secret shows once, in a dialog over the panel.
 */
export function AgentsPanel({ workspace }: { workspace: Workspace }) {
  const agents = useQuery(workspaceAgentsQuery(workspace.id));
  const [adding, setAdding] = useState(false);
  const addButton = useReturnFocus<HTMLButtonElement>(adding);
  const [issued, setIssued] = useState<IssuedToken | undefined>(undefined);
  const [showingIssued, setShowingIssued] = useState(false);

  if (agents.isError) {
    return <ErrorMessage title="Could not load the agents." error={agents.error} />;
  }
  if (agents.isPending) {
    return <p className="text-muted-foreground">Loading agents...</p>;
  }
  const items = agents.data.items;
  const canAdd = roleAllows(workspace.role, "manageMembers");
  const showIssued = (token: IssuedToken) => {
    setIssued(token);
    setShowingIssued(true);
  };
  const add = canAdd && !adding && <AddButton ref={addButton} onClick={() => setAdding(true)} />;

  return (
    <div className="flex flex-col gap-4">
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-4 text-center">
          <span className="flex size-10 items-center justify-center rounded-xl border bg-card text-muted-foreground">
            <BotIcon aria-hidden className="size-5" />
          </span>
          <p className="mt-1 font-semibold">No agents yet</p>
          <p className="max-w-sm text-muted-foreground">
            Agents work on this workspace's boards through the MCP server, each with its own token.
          </p>
          {add !== false && <div className="mt-2">{add}</div>}
        </div>
      ) : (
        <>
          <ul aria-label="Agents" className="flex flex-col gap-1">
            {items.map((agent) => (
              <AgentItem key={agent.id} agent={agent} workspace={workspace} onIssued={showIssued} />
            ))}
          </ul>
          <p className="text-muted-foreground text-xs">
            They connect to the MCP server at{" "}
            <code className="font-mono wrap-anywhere">{mcpUrl(window.location.origin)}</code>.
          </p>
          {add !== false && <div className="border-t pt-4">{add}</div>}
        </>
      )}
      {adding && (
        <AddAgentForm
          workspaceId={workspace.id}
          roles={agentRoleChoices(workspace.role)}
          onIssued={(token) => {
            setAdding(false);
            showIssued(token);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      <IssuedTokenDialog
        issued={issued}
        open={showingIssued}
        onClose={() => setShowingIssued(false)}
      />
    </div>
  );
}

function AddButton({ ref, onClick }: { ref: Ref<HTMLButtonElement>; onClick: () => void }) {
  return (
    <Button ref={ref} variant="outline" onClick={onClick}>
      <PlusIcon data-icon="inline-start" aria-hidden />
      Add agent
    </Button>
  );
}

function AddAgentForm({
  workspaceId,
  roles,
  onIssued,
  onCancel,
}: {
  workspaceId: string;
  roles: readonly AgentRole[];
  onIssued: (issued: IssuedToken) => void;
  onCancel: () => void;
}) {
  const createAgent = useCreateAgent(workspaceId);
  const [name, setName] = useState("");
  const [role, setRole] = useState<AgentRole>("member");
  const [lifetime, setLifetime] = useState<TokenLifetime>("never");

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    try {
      const { agent, token } = await createAgent.mutateAsync({
        name,
        role,
        tokenExpiresAt: expiryOf(lifetime, new Date()),
      });
      onIssued({ agentName: agent.name, secret: token.secret });
    } catch {
      // The form shows the reason below.
    }
  }

  return (
    <form
      aria-label="Add an agent"
      className="flex flex-col gap-2 border-t pt-4"
      onSubmit={(event) => void submit(event)}
    >
      <div className="flex flex-wrap gap-2">
        <Input
          required
          autoFocus
          aria-label="Agent name"
          maxLength={MAX_NAME_LENGTH}
          placeholder="e.g. Planning assistant"
          className="min-w-48 flex-1"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              // Only the form closes, not the window.
              event.preventDefault();
              event.stopPropagation();
              onCancel();
            }
          }}
        />
        <NativeSelect
          aria-label="Agent role"
          value={role}
          onChange={(event) => setRole(choiceOf(event.target.value, roles))}
        >
          {roles.map((choice) => (
            <NativeSelectOption key={choice} value={choice}>
              {ROLE_LABELS[choice]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Token expiry"
          value={lifetime}
          onChange={(event) => setLifetime(choiceOf(event.target.value, TOKEN_LIFETIMES))}
        >
          {TOKEN_LIFETIMES.map((choice) => (
            <NativeSelectOption key={choice} value={choice}>
              {TOKEN_LIFETIME_LABELS[choice]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button type="submit" disabled={createAgent.isPending}>
          {createAgent.isPending ? "Adding..." : "Add"}
        </Button>
        <Button type="button" variant="ghost" disabled={createAgent.isPending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {createAgent.isError && (
        <p role="alert" className="text-destructive">
          {errorMessage(createAgent.error)}
        </p>
      )}
    </form>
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
  const [confirming, setConfirming] = useState(false);
  const canManage = canManageRole(workspace.role, agent.role);

  async function chooseRole(role: AgentRole): Promise<void> {
    try {
      await updateAgent.mutateAsync({ agentId: agent.id, changes: { role } });
    } catch (error) {
      toast.error(`Could not change the role of ${agent.name}.`, {
        description: errorMessage(error),
      });
    }
  }

  async function issue(lifetime: TokenLifetime): Promise<void> {
    try {
      const token = await issueToken.mutateAsync({
        agentId: agent.id,
        expiresAt: expiryOf(lifetime, new Date()),
      });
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
    <li className="flex flex-col gap-1.5 py-1.5">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <BotIcon className="size-4" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          {canManage ? (
            <InlineRename
              className="font-medium"
              name={agent.name}
              label={`agent ${agent.name}`}
              onRename={(name) => updateAgent.mutateAsync({ agentId: agent.id, changes: { name } })}
            />
          ) : (
            <span className="truncate font-medium">{agent.name}</span>
          )}
          <span className="text-muted-foreground text-xs">
            Created {timeAgo(agent.createdAt, new Date())}
          </span>
        </div>
        {canManage && (
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={issueToken.isPending}
              render={
                <Button variant="ghost" size="sm" aria-label={`New token for ${agent.name}`} />
              }
            >
              New token
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto min-w-44">
              <DropdownMenuGroup>
                <DropdownMenuLabel>New token</DropdownMenuLabel>
                {TOKEN_LIFETIMES.map((lifetime) => (
                  <DropdownMenuItem key={lifetime} onClick={() => void issue(lifetime)}>
                    {TOKEN_LIFETIME_LABELS[lifetime]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <RoleMenu
          role={agent.role}
          roleChoices={canManage ? agentRoleChoices(workspace.role) : []}
          name={agent.name}
          disabled={updateAgent.isPending || deleteAgent.isPending}
          onRoleChange={(role) => void chooseRole(role)}
          actions={
            canManage ? (
              <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
                Delete agent
              </DropdownMenuItem>
            ) : undefined
          }
        />
      </div>
      <TokenList agent={agent} workspaceId={workspace.id} canManage={canManage} />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${agent.name}?`}
        description="Its tokens stop working at once. Cards it made stay."
        confirmLabel="Delete"
        onConfirm={() => void remove()}
      />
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
      <p className="ml-11 text-muted-foreground text-xs">
        No tokens: it can't call the API until it gets one.
      </p>
    );
  }
  return (
    <ul aria-label={`Tokens of ${agent.name}`} className="ml-11 flex flex-col gap-1">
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
    <li className="flex flex-wrap items-center gap-x-3 rounded-md bg-muted/50 px-2 py-1 text-xs">
      <code className="font-mono">{token.hint}...</code>
      <span className="text-muted-foreground">Created {timeAgo(token.createdAt, now)}</span>
      <span className="text-muted-foreground">{tokenUseText(token.lastUsedAt, now)}</span>
      {token.expiresAt !== null && (
        <span
          title={new Date(token.expiresAt).toLocaleString()}
          className={
            hasExpired(token.expiresAt, now) ? "text-destructive" : "text-muted-foreground"
          }
        >
          {tokenExpiryText(token.expiresAt, now)}
        </span>
      )}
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
