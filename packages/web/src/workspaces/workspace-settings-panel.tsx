import type { Workspace } from "@kanbranch/api-client";
import { roleAllows } from "@kanbranch/core";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { DeleteSetting } from "@/components/delete-setting";
import { NameSetting } from "@/components/name-setting";
import { SettingRow } from "@/components/setting-row";
import { Button } from "@/components/ui/button";
import { useDeleteWorkspace, useEditWorkspace } from "./use-workspace-edits";
import { useExportWorkspace } from "./workspace-export";

/** A workspace's name, exporting it and deleting it, for the roles allowed to. */
export function WorkspaceSettingsPanel({ workspace }: { workspace: Workspace }) {
  const editWorkspace = useEditWorkspace(workspace.id);
  const deleteWorkspace = useDeleteWorkspace(workspace.id);
  const canRename = roleAllows(workspace.role, "editWorkspace");

  async function rename(name: string): Promise<void> {
    await editWorkspace.mutateAsync({ name });
    toast.success(`Renamed the workspace to ${name}.`);
  }

  return (
    <div className="flex flex-col gap-6">
      <NameSetting
        name={workspace.name}
        detail="Shown in the sidebar and to every member."
        onRename={canRename ? rename : undefined}
      />
      {roleAllows(workspace.role, "exportWorkspace") && <ExportSetting workspace={workspace} />}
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
          Only owners and admins can rename or export this workspace, and only owners can delete it.
        </p>
      )}
    </div>
  );
}

/** Downloads everything the workspace holds as a file. */
function ExportSetting({ workspace }: { workspace: Workspace }) {
  const exportWorkspace = useExportWorkspace(workspace.id);

  return (
    <SettingRow
      label="Export workspace"
      detail="Downloads its boards, cards and history as a JSON file. Only for owners and admins."
    >
      <Button
        variant="outline"
        className="px-3"
        aria-label="Export workspace"
        disabled={exportWorkspace.isPending}
        onClick={() =>
          exportWorkspace.mutate(undefined, {
            onError: (error) =>
              toast.error(`Could not export ${workspace.name}.`, {
                description: errorMessage(error),
              }),
          })
        }
      >
        {exportWorkspace.isPending ? "Exporting…" : "Export"}
      </Button>
    </SettingRow>
  );
}
