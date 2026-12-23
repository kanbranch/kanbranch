import type { Workspace } from "@kanbranch/api-client";
import { useNavigate } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import type { WindowTokens } from "@/components/content-area";
import { FloatingWindow } from "@/components/floating-window";
import { NameForm } from "@/components/name-form";
import { ImportWorkspace } from "./import-workspace";
import { useCreateWorkspace } from "./use-workspace-edits";

/** The size of windows that only ask for the name of something new. */
export const NAMING_WINDOW_TOKENS: WindowTokens = { "--win-width": "480px" };

/** A window that makes a workspace, empty or from an exported one, then opens it. */
export function NewWorkspaceWindow({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const createWorkspace = useCreateWorkspace();
  const navigate = useNavigate();

  async function show({ id: workspaceId }: Workspace): Promise<void> {
    onOpenChange(false);
    await navigate({ to: "/workspaces/$workspaceId", params: { workspaceId } });
  }

  return (
    <FloatingWindow
      title="New workspace"
      icon={<PlusIcon aria-hidden />}
      tokens={NAMING_WINDOW_TOKENS}
      open={open}
      onOpenChange={onOpenChange}
    >
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground">
          A workspace holds boards, and the people and agents who work on them.
        </p>
        <NameForm
          label="Workspace name"
          hideLabel
          placeholder="e.g. Acme"
          submitLabel="Create workspace"
          pendingLabel="Creating..."
          onSubmit={async (name) => show(await createWorkspace.mutateAsync(name))}
        />
        <ImportWorkspace onImported={show} />
      </div>
    </FloatingWindow>
  );
}
