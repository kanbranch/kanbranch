import type { Workspace } from "@kanbranch/api-client";
import { roleAllows } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { workspaceQuery } from "@/api/queries";
import { ConfirmButton } from "@/components/confirm-button";
import { ErrorMessage } from "@/components/error-message";
import { NameForm } from "@/components/name-form";
import { useDeleteWorkspace, useRenameWorkspace } from "./use-workspace-edits";
import { WorkspaceHeader } from "./workspace-header";

/** A workspace's name, and deleting it, for the roles allowed to change them. */
export function WorkspaceSettingsPage({ workspaceId }: { workspaceId: string }) {
  const workspace = useQuery(workspaceQuery(workspaceId));

  if (workspace.isError) {
    return <ErrorMessage title="Could not load the workspace." error={workspace.error} />;
  }
  if (workspace.isPending) {
    return <p className="p-6 text-muted-foreground">Loading settings...</p>;
  }
  const { role } = workspace.data;

  return (
    <div className="flex flex-col">
      <WorkspaceHeader workspace={workspace.data} page="Settings" />
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 p-6">
        <h1 className="font-semibold text-2xl">Settings</h1>
        {roleAllows(role, "renameWorkspace") ? (
          <RenameWorkspace key={workspace.data.name} workspace={workspace.data} />
        ) : (
          <p className="text-muted-foreground text-sm">
            Only owners and admins can rename this workspace, and only owners can delete it.
          </p>
        )}
        {roleAllows(role, "deleteWorkspace") && <DeleteWorkspace workspace={workspace.data} />}
      </main>
    </div>
  );
}

function RenameWorkspace({ workspace }: { workspace: Workspace }) {
  const renameWorkspace = useRenameWorkspace(workspace.id);

  return (
    <NameForm
      label="Name"
      initialName={workspace.name}
      submitLabel="Save"
      pendingLabel="Saving..."
      onSubmit={async (name) => {
        await renameWorkspace.mutateAsync(name);
        toast.success(`Renamed the workspace to ${name}.`);
      }}
    />
  );
}

function DeleteWorkspace({ workspace }: { workspace: Workspace }) {
  const deleteWorkspace = useDeleteWorkspace(workspace.id);

  async function remove(): Promise<void> {
    try {
      await deleteWorkspace.mutateAsync();
      toast.success(`Deleted ${workspace.name}.`);
    } catch (error) {
      toast.error(`Could not delete ${workspace.name}.`, { description: errorMessage(error) });
    }
  }

  return (
    <section aria-labelledby="delete-workspace" className="flex flex-col items-start gap-2">
      <h2 id="delete-workspace" className="font-medium">
        Delete this workspace
      </h2>
      <p className="text-muted-foreground text-sm">
        Its boards, with all their cards, and its agents go with it. Members lose access.
      </p>
      <ConfirmButton
        variant="destructive"
        label="Delete workspace"
        title={`Delete ${workspace.name}?`}
        description="Its boards, cards and agents go with it. This can't be undone."
        pending={deleteWorkspace.isPending}
        onConfirm={() => void remove()}
      />
    </section>
  );
}
