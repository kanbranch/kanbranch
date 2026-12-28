import type { Agent, Invitation, Workspace, WorkspaceRole } from "@kanbranch/api-client";
import { roleAllows } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { agentsWithTokensOf } from "@/agents/agent-text";
import { errorMessage } from "@/api/client";
import {
  sessionQuery,
  workspaceAgentsQuery,
  workspaceInvitationsQuery,
  workspaceMembersQuery,
} from "@/api/queries";
import { ChoiceRadios, type ChoiceText } from "@/components/choice-radios";
import { ConfirmDialog } from "@/components/confirm-button";
import { ErrorMessage } from "@/components/error-message";
import { NameInitial } from "@/components/name-initial";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useExitWorkspace } from "@/workspaces/use-workspace-edits";
import { InvitationList } from "./invitation-list";
import { type MemberRow, memberRows, ROLE_LABELS, type Viewer } from "./member-rows";
import { RoleMenu } from "./role-menu";
import { type Aftermath, useAddMember, useChangeRole, useRemoveMember } from "./use-member-edits";

/**
 * A workspace's members with their roles, which a pill beside each changes, with leaving or
 * removing them, as far as the viewer may. Owners and admins see who is invited and add people
 * below.
 */
export function MembersPanel({ workspace }: { workspace: Workspace }) {
  const members = useQuery(workspaceMembersQuery(workspace.id));
  const session = useQuery(sessionQuery());
  const managesMembers = roleAllows(workspace.role, "manageMembers");
  const agents = useQuery({ ...workspaceAgentsQuery(workspace.id), enabled: managesMembers });
  const invitations = useQuery({
    ...workspaceInvitationsQuery(workspace.id),
    enabled: managesMembers,
  });

  if (members.isError) {
    return <ErrorMessage title="Could not load the members." error={members.error} />;
  }
  if (members.isPending || !session.data) {
    return <p className="text-muted-foreground">Loading members...</p>;
  }
  const viewer: Viewer = { userId: session.data.user.id, role: workspace.role };
  const rows = memberRows(members.data.items, viewer);
  const viewerIsSoleOwner = rows.some((row) => row.isViewer && row.isSoleOwner);

  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Members" className="flex flex-col gap-1">
        {rows.map((row) => (
          <MemberItem
            key={row.member.userId}
            row={row}
            workspace={workspace}
            agents={agents.data?.items}
            invitations={invitations.data?.items}
          />
        ))}
      </ul>
      {managesMembers && <InvitationList workspace={workspace} />}
      {viewerIsSoleOwner && (
        <p className="text-muted-foreground">
          You are the only owner. Make someone else an owner before you step down or leave.
        </p>
      )}
      {managesMembers && <InviteForm workspaceId={workspace.id} />}
    </div>
  );
}

/**
 * Adds someone as a member, or emails them an invitation when no account has confirmed their
 * address. The pill on their row changes the role later.
 */
function InviteForm({ workspaceId }: { workspaceId: string }) {
  const addMember = useAddMember(workspaceId);
  const [email, setEmail] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    try {
      const added = await addMember.mutateAsync({ email, role: "member" });
      if ("userId" in added) {
        toast.success(`Added ${added.name} as ${ROLE_LABELS[added.role].toLowerCase()}.`);
      } else {
        toast.success(`Invited ${added.email}.`, {
          description: "They join once they confirm this address on KanBranch.",
        });
      }
      setEmail("");
    } catch {
      // The form shows the reason below.
    }
  }

  return (
    <form
      aria-label="Add a member"
      className="flex flex-col gap-2 border-t pt-4"
      onSubmit={(event) => void submit(event)}
    >
      <div className="flex gap-2">
        <Input
          type="email"
          required
          aria-label="Email"
          placeholder="Email of who to invite"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button type="submit" disabled={addMember.isPending}>
          {addMember.isPending ? "Inviting..." : "Invite"}
        </Button>
      </div>
      {addMember.isError && (
        <p role="alert" className="text-destructive">
          {errorMessage(addMember.error)}
        </p>
      )}
    </form>
  );
}

/** What becomes of what someone leaves behind when they stop managing the workspace. */
const FATES = ["end", "keep"] as const;
type Fate = (typeof FATES)[number];

const TOKEN_FATE_TEXT: Record<Fate, ChoiceText> = {
  end: {
    label: "Revoke them",
    detail: "Agents using them stop working until they get new ones.",
  },
  keep: {
    label: "Keep them",
    detail: "Whoever has a copy can still use the workspace through them.",
  },
};

const INVITATION_FATE_TEXT: Record<Fate, ChoiceText> = {
  end: {
    label: "Cancel them",
    detail: "They no longer let anyone in.",
  },
  keep: {
    label: "Keep them",
    detail: "Whoever has one of these addresses can still join.",
  },
};

const NO_AFTERMATH: Aftermath = { revokeTokens: false, cancelInvitations: false };

/** Asks what becomes of something someone leaves behind, which `about` names. */
function FateChoice({
  about,
  text,
  value,
  onChange,
}: {
  about: string;
  text: Record<Fate, ChoiceText>;
  value: Fate;
  onChange: (fate: Fate) => void;
}) {
  return (
    <fieldset className="text-sm">
      <legend className="mb-2 wrap-anywhere">{about}</legend>
      <ChoiceRadios choices={FATES} text={text} value={value} onChange={onChange} />
    </fieldset>
  );
}

function MemberItem({
  row,
  workspace,
  agents,
  invitations,
}: {
  row: MemberRow;
  workspace: Workspace;
  /** The workspace's agents, unless they aren't loaded or the viewer doesn't manage them. */
  agents: readonly Agent[] | undefined;
  /** Its open invitations, unless likewise. */
  invitations: readonly Invitation[] | undefined;
}) {
  const { member } = row;
  const changeRole = useChangeRole(workspace.id);
  const exitWorkspace = useExitWorkspace(workspace.id);
  const removeMember = useRemoveMember(workspace.id, row.isViewer ? exitWorkspace : undefined);
  const [confirming, setConfirming] = useState(false);
  const [demoting, setDemoting] = useState(false);
  const [demotedTo, setDemotedTo] = useState<WorkspaceRole>("member");
  const [tokenFate, setTokenFate] = useState<Fate>("end");
  const [invitationFate, setInvitationFate] = useState<Fate>("end");
  const agentNames = agents && agentsWithTokensOf(member.userId, agents, new Date());
  const mayHaveTokens = agentNames === undefined || agentNames.length > 0;
  const invitedEmails = invitations
    ?.filter(({ createdBy }) => createdBy?.id === member.userId)
    .map(({ email }) => email);
  const mayHaveInvited = invitedEmails === undefined || invitedEmails.length > 0;
  const leavesBehind = mayHaveTokens || mayHaveInvited;
  const fateChoices = leavesBehind && (
    <div className="flex flex-col gap-4">
      {mayHaveTokens && (
        <FateChoice
          about={issuedTokensText(member.name, agentNames)}
          text={TOKEN_FATE_TEXT}
          value={tokenFate}
          onChange={setTokenFate}
        />
      )}
      {mayHaveInvited && (
        <FateChoice
          about={sentInvitationsText(member.name, invitedEmails)}
          text={INVITATION_FATE_TEXT}
          value={invitationFate}
          onChange={setInvitationFate}
        />
      )}
    </div>
  );
  const aftermath: Aftermath = {
    revokeTokens: mayHaveTokens && tokenFate === "end",
    cancelInvitations: mayHaveInvited && invitationFate === "end",
  };

  function resetFates(): void {
    setTokenFate("end");
    setInvitationFate("end");
  }

  function chooseRole(choice: WorkspaceRole): void {
    const stopsManaging =
      roleAllows(member.role, "manageMembers") && !roleAllows(choice, "manageMembers");
    if (stopsManaging && leavesBehind) {
      resetFates();
      setDemotedTo(choice);
      setDemoting(true);
    } else {
      void switchRole(choice, NO_AFTERMATH);
    }
  }

  async function switchRole(role: WorkspaceRole, aftermath: Aftermath): Promise<void> {
    try {
      await changeRole.mutateAsync({ userId: member.userId, role, ...aftermath });
    } catch (error) {
      toast.error(`Could not change the role of ${member.name}.`, {
        description: errorMessage(error),
      });
    }
  }

  async function exit(aftermath: Aftermath): Promise<void> {
    try {
      await removeMember.mutateAsync({ userId: member.userId, ...aftermath });
    } catch (error) {
      toast.error(
        row.isViewer ? `Could not leave ${workspace.name}.` : `Could not remove ${member.name}.`,
        { description: errorMessage(error) },
      );
      return;
    }
    if (row.isViewer) {
      toast.success(`You left ${workspace.name}.`);
    } else {
      toast.success(`Removed ${member.name}.`);
    }
  }

  return (
    <li className="flex items-center gap-3 py-1.5">
      <NameInitial name={member.name} className="size-8 rounded-full bg-muted text-[13px]" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">
          {member.name}
          {row.isViewer && <span className="font-normal text-muted-foreground"> (you)</span>}
        </span>
        <span className="truncate text-muted-foreground text-xs">{member.email}</span>
      </div>
      <RoleMenu
        role={member.role}
        roleChoices={row.roleChoices}
        name={member.name}
        disabled={changeRole.isPending || removeMember.isPending}
        onRoleChange={chooseRole}
        actions={
          row.exit === undefined ? undefined : (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                resetFates();
                setConfirming(true);
              }}
            >
              {row.exit === "leave" ? "Leave workspace" : "Remove from workspace"}
            </DropdownMenuItem>
          )
        }
      />
      {row.exit === "leave" && (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={`Leave ${workspace.name}?`}
          description="You lose access to its boards until someone adds you again."
          confirmLabel="Leave"
          onConfirm={() => void exit(NO_AFTERMATH)}
        />
      )}
      {row.exit === "remove" && (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={`Remove ${member.name}?`}
          description="They lose access to this workspace's boards. You can add them again later."
          confirmLabel="Remove"
          details={fateChoices}
          onConfirm={() => void exit(aftermath)}
        />
      )}
      <ConfirmDialog
        open={demoting}
        onOpenChange={setDemoting}
        title={`Make ${member.name} a ${ROLE_LABELS[demotedTo].toLowerCase()}?`}
        description={
          row.isViewer
            ? "You stop managing this workspace's members and agents."
            : "They stop managing this workspace's members and agents."
        }
        confirmLabel="Change role"
        details={fateChoices}
        onConfirm={() => void switchRole(demotedTo, aftermath)}
      />
    </li>
  );
}

/** Whom `name` invited who hasn't joined yet, as far as known. */
function sentInvitationsText(name: string, emails: readonly string[] | undefined): string {
  return emails === undefined
    ? `${name} may have invited people who haven't joined yet.`
    : `${name} invited ${new Intl.ListFormat("en").format(emails)}, not joined yet.`;
}

/** Which agents have tokens `name` issued, as far as known. */
function issuedTokensText(name: string, agentNames: readonly string[] | undefined): string {
  return agentNames === undefined
    ? `${name} may have issued tokens for this workspace's agents.`
    : `${name} issued tokens for ${new Intl.ListFormat("en").format(agentNames)}.`;
}
