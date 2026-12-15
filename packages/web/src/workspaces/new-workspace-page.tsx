import { useNavigate } from "@tanstack/react-router";
import { ClosePageButton } from "@/components/close-page-button";
import { NameForm } from "@/components/name-form";
import { useGoBack } from "@/components/use-go-back";
import { useCreateWorkspace } from "./use-workspace-edits";

/** Makes a workspace and opens it. Its X, or Escape, goes back to the page before. */
export function NewWorkspacePage() {
  const createWorkspace = useCreateWorkspace();
  const navigate = useNavigate();
  const goBack = useGoBack();

  return (
    <div className="flex flex-col">
      <div className="px-4 py-2">
        <ClosePageButton label="Cancel" disabled={createWorkspace.isPending} onClose={goBack} />
      </div>
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 p-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-semibold text-2xl">New workspace</h1>
          <p className="text-muted-foreground text-sm">
            A workspace holds boards, and the people and agents who work on them.
          </p>
        </div>
        <NameForm
          label="Workspace name"
          hideLabel
          placeholder="e.g. Acme"
          submitLabel="Create workspace"
          pendingLabel="Creating..."
          onSubmit={async (name) => {
            const workspace = await createWorkspace.mutateAsync(name);
            await navigate({
              to: "/workspaces/$workspaceId",
              params: { workspaceId: workspace.id },
            });
          }}
        />
      </main>
    </div>
  );
}
