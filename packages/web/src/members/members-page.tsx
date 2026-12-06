import { assignableRoles, roleAllows } from "@kanbranch/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { sessionQuery, workspaceMembersQuery, workspaceQuery } from "@/api/queries";
import type { Workspace, WorkspaceRole } from "@/api/types";
import { AccountMenu } from "@/auth/account-menu";
import { ErrorMessage } from "@/components/error-message";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { type MemberRow, memberRows, ROLE_LABELS, type Viewer } from "./member-rows";
import { useAddMember, useChangeRole, useRemoveMember } from "./use-member-edits";

/** A workspace's members: who they are, their roles, and adding, changing or removing them. */
export function MembersPage({ workspaceId }: { workspaceId: string }) {
  const workspace = useQuery(workspaceQuery(workspaceId));
  const members = useQuery(workspaceMembersQuery(workspaceId));
  const session = useQuery(sessionQuery());

  if (workspace.isError) {
    return <ErrorMessage title="Could not load the workspace." error={workspace.error} />;
  }
  if (members.isError) {
    return <ErrorMessage title="Could not load the members." error={members.error} />;
  }
  if (workspace.isPending || members.isPending || !session.data) {
    return <p className="p-6 text-muted-foreground">Loading members...</p>;
  }
  const viewer: Viewer = { userId: session.data.user.id, role: workspace.data.role };
  const rows = memberRows(members.data.items, viewer);
  const viewerIsSoleOwner = rows.some((row) => row.isViewer && row.isSoleOwner);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-2">
        <Link to="/" className="text-muted-foreground text-sm hover:text-foreground">
          Boards
        </Link>
        <span className="text-muted-foreground text-sm">{workspace.data.name}</span>
        <h1 className="font-semibold text-lg">Members</h1>
        <div className="ml-auto">
          <AccountMenu />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 p-6">
        {roleAllows(viewer.role, "manageMembers") && (
          <AddMemberForm workspaceId={workspaceId} roles={assignableRoles(viewer.role)} />
        )}
        <section aria-labelledby="member-list" className="flex flex-col gap-2">
          <h2 id="member-list" className="font-medium text-muted-foreground text-sm">
            {rows.length === 1 ? "1 member" : `${rows.length} members`}
          </h2>
          <ul className="flex flex-col divide-y rounded-lg border">
            {rows.map((row) => (
              <MemberItem key={row.member.userId} row={row} workspace={workspace.data} />
            ))}
          </ul>
          {viewerIsSoleOwner && (
            <p className="text-muted-foreground text-sm">
              You are the only owner. Make someone else an owner before you step down or leave.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}

function AddMemberForm({
  workspaceId,
  roles,
}: {
  workspaceId: string;
  roles: readonly WorkspaceRole[];
}) {
  const addMember = useAddMember(workspaceId);
  const [role, setRole] = useState<WorkspaceRole>("member");
  const [email, setEmail] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    try {
      const member = await addMember.mutateAsync({ email, role });
      toast.success(`Added ${member.name} as ${ROLE_LABELS[member.role].toLowerCase()}.`);
      setEmail("");
    } catch {
      // The form shows the reason below.
    }
  }

  return (
    <section aria-labelledby="add-member" className="flex flex-col gap-3">
      <h2 id="add-member" className="font-medium text-muted-foreground text-sm">
        Add someone with a KanBranch account
      </h2>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void submit(event)}>
        <div className="flex min-w-56 flex-1 flex-col gap-1.5">
          <Label htmlFor="member-email">Email</Label>
          <Input
            id="member-email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="member-role">Role</Label>
          <NativeSelect
            id="member-role"
            value={role}
            onChange={(event) => setRole(roleOf(event.target.value, roles))}
          >
            {roles.map((choice) => (
              <NativeSelectOption key={choice} value={choice}>
                {ROLE_LABELS[choice]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" disabled={addMember.isPending}>
          {addMember.isPending ? "Adding..." : "Add member"}
        </Button>
      </form>
      {addMember.isError && (
        <p role="alert" className="text-destructive text-sm">
          {errorMessage(addMember.error)}
        </p>
      )}
    </section>
  );
}

function MemberItem({ row, workspace }: { row: MemberRow; workspace: Workspace }) {
  const { member } = row;
  const changeRole = useChangeRole(workspace.id);
  const removeMember = useRemoveMember(workspace.id);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function chooseRole(role: WorkspaceRole): Promise<void> {
    try {
      await changeRole.mutateAsync({ userId: member.userId, role });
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
        {
          description: errorMessage(error),
        },
      );
      return;
    }
    if (row.isViewer) {
      await navigate({ to: "/" });
      queryClient.removeQueries({ queryKey: ["workspaces", workspace.id] });
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      toast.success(`You left ${workspace.name}.`);
    } else {
      toast.success(`Removed ${member.name}.`);
    }
  }

  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-sm">
          {member.name}
          {row.isViewer && <span className="font-normal text-muted-foreground"> (you)</span>}
        </span>
        <span className="truncate text-muted-foreground text-xs">{member.email}</span>
      </div>
      {row.roleChoices.length > 0 ? (
        <NativeSelect
          size="sm"
          aria-label={`Role of ${member.name}`}
          value={member.role}
          disabled={changeRole.isPending}
          onChange={(event) => void chooseRole(roleOf(event.target.value, row.roleChoices))}
        >
          {row.roleChoices.map((choice) => (
            <NativeSelectOption key={choice} value={choice}>
              {ROLE_LABELS[choice]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ) : (
        <span className="text-muted-foreground text-sm">{ROLE_LABELS[member.role]}</span>
      )}
      {row.exit !== undefined && (
        <ConfirmExit
          exit={row.exit}
          name={row.exit === "leave" ? workspace.name : member.name}
          pending={removeMember.isPending}
          onConfirm={() => void exit()}
        />
      )}
    </li>
  );
}

const EXIT_TEXT = {
  leave: {
    button: "Leave",
    title: (workspaceName: string) => `Leave ${workspaceName}?`,
    description: "You lose access to its boards until someone adds you again.",
  },
  remove: {
    button: "Remove",
    title: (memberName: string) => `Remove ${memberName}?`,
    description: "They lose access to this workspace's boards. You can add them again later.",
  },
} as const;

/** The Leave or Remove button, which asks first. */
function ConfirmExit({
  exit,
  name,
  pending,
  onConfirm,
}: {
  exit: "leave" | "remove";
  name: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  const text = EXIT_TEXT[exit];

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            aria-label={exit === "remove" ? `Remove ${name}` : undefined}
          />
        }
      >
        {text.button}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{text.title(name)}</AlertDialogTitle>
          <AlertDialogDescription>{text.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            {text.button}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** The role a select chose, checked against the ones it offered. */
function roleOf(value: string, choices: readonly WorkspaceRole[]): WorkspaceRole {
  const role = choices.find((choice) => choice === value);
  if (role === undefined) {
    throw new Error(`"${value}" is not one of the offered roles: ${choices.join(", ")}.`);
  }
  return role;
}
