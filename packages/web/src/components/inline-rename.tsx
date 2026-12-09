import { PencilIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NameForm } from "./name-form";
import { useReturnFocus } from "./use-return-focus";

/**
 * A name with a button that turns it into a field, for renaming things in a list.
 *
 * Enter or Save keeps the new name, Escape or Cancel the old one. If `onRename` fails, the
 * field stays open with the reason. Focus goes back to the button afterwards.
 */
export function InlineRename({
  name,
  label,
  onRename,
  className,
}: {
  name: string;
  /** What is being renamed, for screen readers, e.g. "agent Planner". */
  label: string;
  /** Rejects when the API refuses the name. */
  onRename: (name: string) => Promise<unknown>;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const renameButton = useReturnFocus<HTMLButtonElement>(editing);

  if (editing) {
    return (
      <NameForm
        className={cn("min-w-0 flex-1", className)}
        label={`New name for ${label}`}
        hideLabel
        initialName={name}
        submitLabel="Save"
        pendingLabel="Saving..."
        focusOnMount
        onSubmit={async (newName) => {
          await onRename(newName);
          setEditing(false);
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }
  return (
    <div className={cn("flex min-w-0 items-center gap-1", className)}>
      <span className="truncate">{name}</span>
      <Button
        ref={renameButton}
        variant="ghost"
        size="icon-xs"
        aria-label={`Rename ${label}`}
        onClick={() => setEditing(true)}
      >
        <PencilIcon aria-hidden />
      </Button>
    </div>
  );
}
