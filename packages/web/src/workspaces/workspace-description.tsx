import type { Workspace } from "@kanbranch/api-client";
import { roleAllows } from "@kanbranch/core";
import { PencilIcon } from "lucide-react";
import { type FormEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { errorMessage } from "@/api/client";
import { DescriptionField } from "@/boards/description-field";
import { IconButton } from "@/components/icon-button";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { useReturnFocus } from "@/components/use-return-focus";
import { cn } from "@/lib/utils";
import { useEditWorkspace } from "./use-workspace-edits";

/** A small text button whose label lines up with the text above it. */
const TEXT_BUTTON =
  "-ml-2 h-[26px] self-start rounded-md px-2 text-[13px] text-muted-foreground aria-expanded:not-hover:bg-transparent aria-expanded:not-hover:text-muted-foreground";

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
      <Button ref={button} variant="ghost" className={TEXT_BUTTON} onClick={() => setEditing(true)}>
        Add a description
      </Button>
    ) : null;
  }
  return (
    <section aria-label="Description" className="ws-desc relative">
      <CollapsibleText text={workspace.description} className={cn(canEdit && "mr-7")} />
      {canEdit && (
        <IconButton
          ref={button}
          label="Edit description"
          variant="ghost"
          className="absolute top-0 right-0 size-7 text-muted-foreground"
          onClick={() => setEditing(true)}
        >
          <PencilIcon aria-hidden />
        </IconButton>
      )}
    </section>
  );
}

/** Markdown of which only the first lines show, when it is long, until the viewer asks for more. */
function CollapsibleText({ text, className }: { text: string; className?: string }) {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const boxId = useId();

  useLayoutEffect(() => {
    const element = box.current;
    // Expanded, nothing is cut off to measure: what it was when collapsed still holds.
    if (element === null || expanded) {
      return;
    }
    const measure = () => setOverflowing(element.scrollHeight > element.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded]);

  return (
    <>
      <div
        ref={box}
        id={boxId}
        data-overflowing={overflowing || undefined}
        className={cn(!expanded && "ws-desc-collapsed", className)}
        // Collapsed, only the browser scrolls it, to a focused link or a match of its own search.
        onScroll={(event) => {
          if (event.target === box.current && box.current.scrollTop > 0) {
            setExpanded(true);
          }
        }}
      >
        <Markdown text={text} />
      </div>
      {overflowing && (
        <Button
          variant="ghost"
          className={cn(TEXT_BUTTON, "mt-1")}
          aria-expanded={expanded}
          aria-controls={boxId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show less" : "Show more"}
        </Button>
      )}
    </>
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
