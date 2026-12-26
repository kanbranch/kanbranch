import type { Workspace, WorkspaceRole } from "@kanbranch/api-client";
import { roleAllows } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { sessionQuery, workspaceMembersQuery } from "@/api/queries";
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
import { useAddMember, useChangeRole, useRemoveMember } from "./use-member-edits";

/**
 * A workspace's members with their roles, which a pill beside each changes, with leaving or
 * removing them, as far as the viewer may. Owners and admins see who is invited and add people
 * below.
 */
export function MembersPanel({ workspace }: { workspace: Workspace }) {
  const members = useQuery(workspaceMembersQuery(workspace.id));
  const session = useQuery(sessionQuery());

  if (members.isError) {
    return <ErrorMessage title="Could not load the members." error={members.error} />;
  }
  if (members.isPending || !session.data) {
    return <p className="text-muted-foreground">Loading members...</p>;
  }
  const viewer: Viewer = { userId: session.data.user.id, role: workspace.role };
  const rows = memberRows(members.data.items, viewer);
  const managesMembers = roleAllows(viewer.role, "manageMembers");
  const viewerIsSoleOwner = rows.some((row) => row.isViewer && row.isSoleOwner);

  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Members" className="flex flex-col gap-1">
        {rows.map((row) => (
          <MemberItem key={row.member.userId} row={row} workspace={workspace} />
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

function MemberItem({ row, workspace }: { row: MemberRow; workspace: Workspace }) {
  const { member } = row;
  const changeRole = useChangeRole(workspace.id);
  const exitWorkspace = useExitWorkspace(workspace.id);
  const removeMember = useRemoveMember(workspace.id, row.isViewer ? exitWorkspace : undefined);
  const [confirming, setConfirming] = useState(false);

  async function chooseRole(choice: WorkspaceRole): Promise<void> {
    try {
      await changeRole.mutateAsync({ userId: member.userId, role: choice });
    } catch (error) {
      toast.error(`Could not change the role of ${member.name}.`, {
        description: errorMessage(error),
      });
    }
  }

  async function exit(): Promise<void> {
    try {
      await removeMember.mutateAsync(member.userId);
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
        onRoleChange={(choice) => void chooseRole(choice)}
        actions={
          row.exit === undefined ? undefined : (
            <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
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
          onConfirm={() => void exit()}
        />
      )}
      {row.exit === "remove" && (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={`Remove ${member.name}?`}
          description="They lose access to this workspace's boards. You can add them again later."
          confirmLabel="Remove"
          onConfirm={() => void exit()}
        />
      )}
    </li>
  );
}
