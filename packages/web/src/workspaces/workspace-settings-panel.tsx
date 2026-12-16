import type { Workspace } from "@kanbranch/api-client";
import { roleAllows } from "@kanbranch/core";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { ConfirmButton } from "@/components/confirm-button";
import { MAX_NAME_LENGTH } from "@/components/name-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDeleteWorkspace, useRenameWorkspace } from "./use-workspace-edits";

/** A workspace's name, and deleting it, for the roles allowed to change them. */
export function WorkspaceSettingsPanel({ workspace }: { workspace: Workspace }) {
  const canRename = roleAllows(workspace.role, "renameWorkspace");

  return (
    <div className="flex flex-col gap-6">
      <NameSetting workspace={workspace} canRename={canRename} />
      {roleAllows(workspace.role, "deleteWorkspace") && <DeleteSetting workspace={workspace} />}
      {!canRename && (
        <p className="text-muted-foreground">
          Only owners and admins can rename this workspace, and only owners can delete it.
        </p>
      )}
    </div>
  );
}

/** A setting's name and what it does, with its control beside them. */
function SettingRow({
  label,
  detail,
  controlId,
  children,
}: {
  label: string;
  detail: string;
  /** The control's id, for a label; rows whose control names itself leave it out. */
  controlId?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex flex-col gap-1">
        {controlId === undefined ? (
          <p className="font-semibold">{label}</p>
        ) : (
          <Label htmlFor={controlId} className="font-semibold">
            {label}
          </Label>
        )}
        <p className="text-muted-foreground">{detail}</p>
      </div>
      {children}
    </div>
  );
}

/**
 * The name in a field that saves on Enter or when it loses focus. Escape, or leaving it blank,
 * puts the saved name back.
 */
function NameSetting({ workspace, canRename }: { workspace: Workspace; canRename: boolean }) {
  const id = useId();
  const renameWorkspace = useRenameWorkspace(workspace.id);
  const [draft, setDraft] = useState(workspace.name);
  const [savedName, setSavedName] = useState(workspace.name);
  const [error, setError] = useState<string | undefined>(undefined);
  if (workspace.name !== savedName) {
    setSavedName(workspace.name);
    setDraft(workspace.name);
  }

  async function save(): Promise<void> {
    const name = draft.trim();
    if (name === "" || name === workspace.name) {
      setDraft(workspace.name);
      setError(undefined);
      return;
    }
    try {
      await renameWorkspace.mutateAsync(name);
      setError(undefined);
      toast.success(`Renamed the workspace to ${name}.`);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void save();
  }

  return (
    <SettingRow
      label="Name"
      detail="Shown in the sidebar and to every member."
      controlId={canRename ? id : undefined}
    >
      {canRename ? (
        <form className="flex w-[220px] flex-col gap-1.5" onSubmit={submit}>
          <Input
            id={id}
            maxLength={MAX_NAME_LENGTH}
            value={draft}
            readOnly={renameWorkspace.isPending}
            aria-invalid={error !== undefined}
            aria-describedby={error === undefined ? undefined : `${id}-error`}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => void save()}
            onKeyDown={(event) => {
              if (event.key === "Escape" && draft !== workspace.name) {
                // Only the edit is undone; the next Escape closes the window.
                event.preventDefault();
                event.stopPropagation();
                setDraft(workspace.name);
                setError(undefined);
              }
            }}
          />
          {error !== undefined && (
            <p id={`${id}-error`} role="alert" className="text-destructive text-xs">
              {error}
            </p>
          )}
        </form>
      ) : (
        <p className="w-[220px] truncate font-medium">{workspace.name}</p>
      )}
    </SettingRow>
  );
}

function DeleteSetting({ workspace }: { workspace: Workspace }) {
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
    <SettingRow label="Delete workspace" detail="Removes its boards and cards for everyone.">
      <ConfirmButton
        variant="destructive"
        label="Delete…"
        ariaLabel="Delete workspace"
        confirmLabel="Delete workspace"
        className="h-8 border-destructive/50 bg-transparent px-3 dark:bg-transparent"
        title={`Delete ${workspace.name}?`}
        description="Its boards, cards and agents go with it. This can't be undone."
        pending={deleteWorkspace.isPending}
        onConfirm={() => void remove()}
      />
    </SettingRow>
  );
}
