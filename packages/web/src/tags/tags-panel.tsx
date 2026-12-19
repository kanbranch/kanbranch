import type { LevelColor, Tag, Workspace } from "@kanbranch/api-client";
import { TAG_NAME_MAX_LENGTH } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { workspaceTagsQuery } from "@/api/queries";
import { ColorMenu } from "@/boards/level-colors";
import { ConfirmButton } from "@/components/confirm-button";
import { ErrorMessage } from "@/components/error-message";
import { InlineRename } from "@/components/inline-rename";
import { NameForm } from "@/components/name-form";
import { useCreateTag, useDeleteTag, useUpdateTag } from "./use-tag-edits";

/**
 * The tags a workspace's cards are tagged with, by name. Every member adds, renames, recolors
 * and deletes them; deleting one takes it off its cards.
 */
export function TagsPanel({ workspace }: { workspace: Workspace }) {
  const tags = useQuery(workspaceTagsQuery(workspace.id));
  const createTag = useCreateTag(workspace.id);
  const headingId = useId();

  if (tags.isError) {
    return <ErrorMessage title="Could not load the tags." error={tags.error} />;
  }
  if (tags.isPending) {
    return <p className="text-muted-foreground">Loading tags...</p>;
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h3 id={headingId} className="sr-only">
        Tags
      </h3>
      <p className="text-muted-foreground">
        Cards on this workspace's boards can have any of these tags, which boards filter their cards
        by. Cards get them in their window, where new ones can be made too.
      </p>
      {tags.data.items.length === 0 ? (
        <p className="text-muted-foreground">No tags yet.</p>
      ) : (
        <ul aria-labelledby={headingId} className="flex flex-col">
          {tags.data.items.map((tag) => (
            <TagRow key={tag.id} workspaceId={workspace.id} tag={tag} />
          ))}
        </ul>
      )}
      <NameForm
        label="New tag"
        hideLabel
        placeholder="New tag"
        maxLength={TAG_NAME_MAX_LENGTH}
        submitLabel="Add"
        pendingLabel="Adding..."
        onSubmit={(name) => createTag.mutateAsync({ name })}
      />
    </section>
  );
}

function TagRow({ workspaceId, tag }: { workspaceId: string; tag: Tag }) {
  const updateTag = useUpdateTag(workspaceId);
  const deleteTag = useDeleteTag(workspaceId);

  async function recolor(color: LevelColor): Promise<void> {
    try {
      await updateTag.mutateAsync({ tagId: tag.id, color });
    } catch (error) {
      toast.error(`Could not change the color of ${tag.name}.`, {
        description: errorMessage(error),
      });
    }
  }

  async function remove(): Promise<void> {
    try {
      await deleteTag.mutateAsync(tag.id);
    } catch (error) {
      toast.error(`Could not delete ${tag.name}.`, { description: errorMessage(error) });
    }
  }

  return (
    <li className="flex min-h-10 items-center gap-1">
      <ColorMenu
        name={tag.name}
        color={tag.color}
        disabled={updateTag.isPending}
        onColorChange={(color) => void recolor(color)}
      />
      <InlineRename
        name={tag.name}
        label={`tag ${tag.name}`}
        className="min-w-0 flex-1"
        onRename={(name) => updateTag.mutateAsync({ tagId: tag.id, name })}
      />
      <ConfirmButton
        label="Delete"
        ariaLabel={`Delete tag ${tag.name}`}
        title={`Delete ${tag.name}?`}
        description={`Cards on this workspace's boards lose the tag ${tag.name}.`}
        pending={deleteTag.isPending}
        onConfirm={() => void remove()}
      />
    </li>
  );
}
