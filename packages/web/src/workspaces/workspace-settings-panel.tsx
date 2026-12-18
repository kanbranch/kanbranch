import type { Workspace } from "@kanbranch/api-client";
import { roleAllows } from "@kanbranch/core";
import { toast } from "sonner";
import { DeleteSetting } from "@/components/delete-setting";
import { NameSetting } from "@/components/name-setting";
import { useDeleteWorkspace, useRenameWorkspace } from "./use-workspace-edits";

/** A workspace's name, and deleting it, for the roles allowed to change them. */
export function WorkspaceSettingsPanel({ workspace }: { workspace: Workspace }) {
  const renameWorkspace = useRenameWorkspace(workspace.id);
  const deleteWorkspace = useDeleteWorkspace(workspace.id);
  const canRename = roleAllows(workspace.role, "renameWorkspace");

  async function rename(name: string): Promise<void> {
    await renameWorkspace.mutateAsync(name);
    toast.success(`Renamed the workspace to ${name}.`);
  }

  return (
    <div className="flex flex-col gap-6">
      <NameSetting
        name={workspace.name}
        detail="Shown in the sidebar and to every member."
        onRename={canRename ? rename : undefined}
      />
      {roleAllows(workspace.role, "deleteWorkspace") && (
        <DeleteSetting
          kind="workspace"
          name={workspace.name}
          detail="Removes its boards and cards for everyone."
          warning="Its boards, cards and agents go with it."
          askForName
          pending={deleteWorkspace.isPending}
          onDelete={() => deleteWorkspace.mutateAsync()}
        />
      )}
      {!canRename && (
        <p className="text-muted-foreground">
          Only owners and admins can rename this workspace, and only owners can delete it.
        </p>
      )}
    </div>
  );
}
