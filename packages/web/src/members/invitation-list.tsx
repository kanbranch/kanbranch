import type { Invitation, Workspace, WorkspaceRole } from "@kanbranch/api-client";
import { assignableRoles, canManageRole } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { MailIcon } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { workspaceInvitationsQuery } from "@/api/queries";
import { ErrorMessage } from "@/components/error-message";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { RoleMenu } from "./role-menu";
import { useAddMember, useCancelInvitation, useChangeInvitation } from "./use-member-edits";

/**
 * The people invited to a workspace who haven't joined yet, for its owners and admins: a pill
 * beside each changes the role they get, sends the invitation again or cancels it. Shows nothing
 * while nobody is invited.
 */
export function InvitationList({ workspace }: { workspace: Workspace }) {
  const invitations = useQuery(workspaceInvitationsQuery(workspace.id));

  if (invitations.isError) {
    return <ErrorMessage title="Could not load the invitations." error={invitations.error} />;
  }
  if (invitations.isPending || invitations.data.items.length === 0) {
    return null;
  }
  return (
    <ul aria-label="Invitations" className="flex flex-col gap-1">
      {invitations.data.items.map((invitation) => (
        <InvitationItem key={invitation.id} invitation={invitation} workspace={workspace} />
      ))}
    </ul>
  );
}

function InvitationItem({
  invitation: { id, email, role, createdBy, expiresAt },
  workspace,
}: {
  invitation: Invitation;
  workspace: Workspace;
}) {
  const sendAgain = useAddMember(workspace.id);
  const changeInvitation = useChangeInvitation(workspace.id);
  const cancel = useCancelInvitation(workspace.id);
  const canManage = canManageRole(workspace.role, role);

  /** Runs `change`, saying `done` after it, or that it `failed`. */
  async function attempt(
    change: () => Promise<unknown>,
    failed: string,
    done?: string,
  ): Promise<void> {
    try {
      await change();
    } catch (error) {
      toast.error(failed, { description: errorMessage(error) });
      return;
    }
    if (done !== undefined) {
      toast.success(done);
    }
  }

  return (
    <li className="flex items-center gap-3 py-1.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <MailIcon aria-hidden className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{email}</span>
        <span className="truncate text-muted-foreground text-xs">
          Invited{createdBy && ` by ${createdBy.name}`}, until{" "}
          {new Date(expiresAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
        </span>
      </div>
      <RoleMenu
        role={role}
        roleChoices={canManage ? assignableRoles(workspace.role) : []}
        name={email}
        disabled={sendAgain.isPending || changeInvitation.isPending || cancel.isPending}
        onRoleChange={(choice: WorkspaceRole) =>
          void attempt(
            () => changeInvitation.mutateAsync({ invitationId: id, role: choice }),
            `Could not change the role of ${email}.`,
          )
        }
        actions={
          canManage ? (
            <>
              <DropdownMenuItem
                onClick={() =>
                  void attempt(
                    () => sendAgain.mutateAsync({ email, role }),
                    `Could not invite ${email} again.`,
                    `Invited ${email} again.`,
                  )
                }
              >
                Send again
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() =>
                  void attempt(
                    () => cancel.mutateAsync(id),
                    `Could not cancel the invitation of ${email}.`,
                    `Canceled the invitation of ${email}.`,
                  )
                }
              >
                Cancel invitation
              </DropdownMenuItem>
            </>
          ) : undefined
        }
      />
    </li>
  );
}
