import type { Workspace } from "@kanbranch/api-client";
import { roleAllows } from "@kanbranch/core";
import { PencilIcon, PlusIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { errorMessage } from "@/api/client";
import { DescriptionField } from "@/boards/description-field";
import { IconButton } from "@/components/icon-button";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { useReturnFocus } from "@/components/use-return-focus";
import { useEditWorkspace } from "./use-workspace-edits";

/**
 * A workspace's description on its page, above its boards, in Markdown. Owners and admins write
 * it in place: a button adds one, or edits the one there, and an empty one takes it away.
 */
export function WorkspaceDescription({ workspace }: { workspace: Workspace }) {
  const [editing, setEditing] = useState(false);
  const button = useReturnFocus<HTMLButtonElement>(editing);
  const canEdit = roleAllows(workspace.role, "editWorkspace");

  if (editing) {
    return <DescriptionForm workspace={workspace} onDone={() => setEditing(false)} />;
  }
  if (workspace.description.trim() === "") {
    return canEdit ? (
      <Button
        ref={button}
        variant="ghost"
        size="sm"
        className="self-start text-muted-foreground"
        onClick={() => setEditing(true)}
      >
        <PlusIcon data-icon="inline-start" aria-hidden />
        Add a description
      </Button>
    ) : null;
  }
  return (
    <section
      aria-label="Description"
      className="relative rounded-xl border bg-card py-3 pr-10 pl-4 text-sm"
    >
      <div className="scroll-fade-y max-h-72 overflow-y-auto">
        <Markdown text={workspace.description} />
      </div>
      {canEdit && (
        <IconButton
          ref={button}
          label="Edit description"
          variant="ghost"
          className="absolute top-2 right-2 size-7 text-muted-foreground"
          onClick={() => setEditing(true)}
        >
          <PencilIcon aria-hidden />
        </IconButton>
      )}
    </section>
  );
}

/** Writes the description, saved with Save and left as it was with Cancel or Escape. */
function DescriptionForm({ workspace, onDone }: { workspace: Workspace; onDone: () => void }) {
  const [draft, setDraft] = useState(workspace.description);
  const editWorkspace = useEditWorkspace(workspace.id);

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    try {
      await editWorkspace.mutateAsync({ description: draft });
      onDone();
    } catch {
      // Shown below the field.
    }
  }

  return (
    <form
      aria-label="Description"
      onSubmit={(event) => void save(event)}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onDone();
        }
      }}
      className="flex flex-col gap-2 rounded-xl border bg-card p-3"
    >
      <DescriptionField id="workspace-description" value={draft} onChange={setDraft} writeFirst />
      {editWorkspace.isError && (
        <p role="alert" className="text-destructive text-sm">
          {errorMessage(editWorkspace.error)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={editWorkspace.isPending || draft === workspace.description}
        >
          Save
        </Button>
      </div>
    </form>
  );
}
